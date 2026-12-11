const documentId = /^[A-Za-z0-9_-]{1,80}$/;
const dateFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit'
});
const loading = { status: 'loading', items: [] };
const failed = { status: 'error', items: [] };

export const currentDay = () => dateFormat.format(new Date());
const validId = value => typeof value === 'string' && documentId.test(value);
const string = (value, max) => typeof value === 'string' && value.trim().length > 0 && [...value].length <= max;
const stars = (value, max) => Number.isSafeInteger(value) && value >= 0 && value <= max;
const online = snapshot => !snapshot.metadata.fromCache && !snapshot.metadata.hasPendingWrites;
const ready = (items = []) => ({ status: 'ready', items });

function parseToday(data) {
  if (!string(data?.childName, 80) || !stars(data.starBalance, 1_000_000) ||
      !Array.isArray(data.tasks) || data.tasks.length > 12 || !data.tasks.every(task =>
        validId(task?.id) && string(task.name, 120) && stars(task.starValue, 1_000) &&
        [undefined, 'pending', 'done'].includes(task.status)) ||
      new Set(data.tasks.map(task => task.id)).size !== data.tasks.length) return null;
  return {
    childName: data.childName.trim(), starBalance: data.starBalance,
    tasks: data.tasks.map(({ id, name, starValue, status }) => ({ id, name, starValue, status }))
  };
}

function parseRewards(value) {
  const items = value?.items;
  if (!Array.isArray(items)) return [];
  const seen = new Set();
  return items.flatMap(item => {
    if (!validId(item?.id) || seen.has(item.id) || !string(item.name, 120) ||
        !stars(item.starCost, 1_000_000) || item.starCost === 0) return [];
    seen.add(item.id);
    return [{
      id: item.id, name: item.name, starCost: item.starCost,
      description: string(item.description, 500) ? item.description : undefined,
      emoji: string(item.emoji, 12) ? item.emoji : undefined
    }];
  });
}

function parseNews(value) {
  if (!Array.isArray(value?.items)) return [];
  return value.items.flatMap(item => {
    if (!validId(item?.id) || !string(item.title, 500) || !string(item.source, 100) ||
        !string(item.url, 2048) || !string(item.publishedAt, 40) || !Number.isFinite(Date.parse(item.publishedAt))) return [];
    let url;
    try { url = new URL(item.url); } catch { return []; }
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return [];
    return [{
      id: item.id, title: item.title, source: item.source, url: url.href,
      publishedAt: item.publishedAt, summary: string(item.summary, 2000) ? item.summary : ''
    }];
  });
}

function parseDetails(value) {
  if (!Array.isArray(value?.items)) return new Map();
  return new Map(value.items.filter(item => validId(item?.id)).map(({ id, emoji, startTime }) => [id, {
    emoji: string(emoji, 12) ? emoji : undefined,
    startTime: typeof startTime === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(startTime) ? startTime : undefined
  }]));
}

function reconcileWatches(watches, ids, watch) {
  const wanted = new Set(ids);
  for (const [id, stop] of watches) {
    if (wanted.has(id)) continue;
    watches.delete(id);
    stop();
  }
  for (const id of wanted) {
    if (!watches.has(id)) watches.set(id, watch(id, () => watches.has(id)));
  }
}

// Every listener and its queued callbacks belong to one online family and one login session.
export function watchFamily(store, uid, isCurrent, show) {
  let open = true;
  let family = null;
  const current = () => open && isCurrent();
  const clearFamily = () => {
    const previous = family;
    family = null;
    previous?.stop();
  };
  const failure = error => {
    if (!current()) return;
    clearFamily();
    show(error.code === 'permission-denied' || error.code === 'unauthenticated' ? 'denied' : 'error');
  };
  const stopMember = store.watch(['memberships', uid], snapshot => {
    if (!current()) return;
    const membership = snapshot.data();
    if (!online(snapshot) || membership?.active !== true || !validId(membership.familyId)) {
      clearFamily();
      show(!online(snapshot) ? 'connecting' : 'denied');
      return;
    }
    if (family?.id === membership.familyId) return;
    clearFamily();
    show('checking');
    const access = { id: membership.familyId, scope: crypto.randomUUID(), stop: () => {} };
    family = access;
    access.stop = watchRoutine(store, access, () => current() && family === access, show, failure);
  }, failure);
  return () => {
    open = false;
    stopMember();
    clearFamily();
  };
}

function watchRoutine(store, access, attached, show, failure) {
  const base = ['families', access.id];
  const dayId = currentDay();
  const dayPath = [...base, 'taskDays', dayId];
  const assignmentWatches = new Map();
  const assignments = new Map();
  const completions = new Map();
  const requestWatches = new Map();
  const requests = new Map();
  let routine;
  let catalog = loading;
  let news = loading;
  let details = new Map();
  let day;
  let dayTimer;

  function publish() {
    if (!attached() || !routine) return;
    const now = Date.now();
    const accepting = day && now >= day.opensAt && now < day.closesAt && dayId === currentDay();
    const tasks = new Map(routine.tasks.map(task => [task.id, task]));
    for (const [id, assignment] of assignments) {
      const current = tasks.get(id);
      const completion = completions.get(id);
      const status = completion?.status ?? current?.status;
      const canSubmit = accepting && completions.has(id) && status !== 'done' && status !== 'submitted';
      tasks.set(id, { ...assignment, status, day: canSubmit ? dayId : undefined, completionId: completion?.id });
    }
    const rewards = catalog.status !== 'ready' ? catalog
      : catalog.items.some(item => requests.get(item.id) === 'error') ? failed
      : catalog.items.some(item => !requests.has(item.id)) ? loading
      : ready(catalog.items.map(item => ({ ...item, requested: requests.get(item.id) === 'pending' })));
    show('today', {
      scope: access.scope, familyId: access.id, rewards, news,
      today: {
        ...routine,
        tasks: [...tasks.values()].map(task => ({ ...task, ...details.get(task.id) }))
      }
    });
  }

  const stopToday = store.watch([...base, 'views', 'today'], snapshot => {
    if (!attached()) return;
    routine = undefined;
    if (!online(snapshot)) show('connecting');
    else if (!snapshot.exists()) show('unpublished');
    else {
      routine = parseToday(snapshot.data());
      if (!routine) show('error');
      else publish();
    }
  }, error => { if (attached()) failure(error); });

  function updateDay(snapshot) {
    if (!attached()) return;
    clearTimeout(dayTimer);
    const value = online(snapshot) ? snapshot.data() : undefined;
    const opensAt = value?.opensAt?.toMillis();
    const closesAt = value?.closesAt?.toMillis();
    day = Number.isFinite(opensAt) && Number.isFinite(closesAt) ? { opensAt, closesAt } : undefined;
    const updateWindow = () => {
      if (!attached()) return;
      const now = Date.now();
      const nextChange = [opensAt, closesAt].find(time => time > now);
      if (nextChange !== undefined) dayTimer = setTimeout(updateWindow, Math.min(nextChange - now + 20, 2_147_483_647));
      publish();
    };
    updateWindow();
  }

  function watchCompletion(id, watching) {
    const stop = store.watch([...dayPath, 'completions', id], snapshot => {
      if (!attached() || !watching() || snapshot.metadata.hasPendingWrites) return;
      if (!online(snapshot)) {
        completions.delete(id);
      } else {
        const completion = snapshot.data();
        const status = completion?.status;
        completions.set(id, { id: completion?.submissionId,
          status: status === 'approved' ? 'done' : status === 'pending' ? 'submitted' : status });
      }
      publish();
    }, () => {
      if (!attached() || !watching()) return;
      completions.delete(id);
      publish();
    });
    return () => {
      stop();
      completions.delete(id);
    };
  }

  const stopDay = store.watch(dayPath, updateDay, () => {
    day = undefined;
    publish();
  });
  const stopAssignments = store.watchList([...dayPath, 'tasks'], snapshot => {
    if (!attached()) return;
    assignments.clear();
    if (online(snapshot)) {
      for (const row of snapshot.docs) {
        const task = row.data();
        if (validId(row.id) && string(task?.name, 120) && stars(task.starValue, 1_000)) {
          assignments.set(row.id, { id: row.id, name: task.name, starValue: task.starValue });
        }
      }
    }
    reconcileWatches(assignmentWatches, assignments.keys(), watchCompletion);
    publish();
  }, () => {
    if (!attached()) return;
    assignments.clear();
    reconcileWatches(assignmentWatches, [], watchCompletion);
    publish();
  });

  function watchRequest(id, watching) {
    const stop = store.watch([...base, 'rewardRequests', id], snapshot => {
      if (!attached() || !watching() || snapshot.metadata.hasPendingWrites) return;
      if (online(snapshot)) requests.set(id, snapshot.data()?.status === 'pending' ? 'pending' : 'available');
      else requests.delete(id);
      publish();
    }, () => {
      if (!attached() || !watching()) return;
      requests.set(id, 'error');
      publish();
    });
    return () => {
      stop();
      requests.delete(id);
    };
  }

  function updateRewards(next) {
    if (!attached()) return;
    catalog = next;
    reconcileWatches(requestWatches, catalog.items.map(item => item.id), watchRequest);
    publish();
  }

  const stopRewards = store.watch([...base, 'views', 'rewards'],
    snapshot => updateRewards(online(snapshot) ? ready(parseRewards(snapshot.data())) : loading),
    () => updateRewards(failed));
  const stopNews = store.watch(['clubFeed', 'current'], snapshot => {
    if (!attached()) return;
    news = online(snapshot) ? ready(parseNews(snapshot.data())) : loading;
    publish();
  }, () => {
    news = failed;
    publish();
  });
  const stopDetails = store.watch([...base, 'views', 'taskDetails'], snapshot => {
    if (!attached()) return;
    details = online(snapshot) ? parseDetails(snapshot.data()) : new Map();
    publish();
  }, () => {
    details = new Map();
    publish();
  });

  return () => {
    clearTimeout(dayTimer);
    for (const stop of [stopToday, stopDay, stopAssignments, stopRewards, stopNews, stopDetails]) stop();
    reconcileWatches(requestWatches, [], watchRequest);
    reconcileWatches(assignmentWatches, [], watchCompletion);
  };
}
