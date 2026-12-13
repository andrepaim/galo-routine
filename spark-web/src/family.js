import { isRoutineTaskDue, parseRoutineTask, routineDayId, scheduledFields } from '../../firebase/routine-schedule.mjs';

const documentId = /^[A-Za-z0-9_-]{1,80}$/;
const submissionId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const loading = { status: 'loading', items: [] };
const failed = { status: 'error', items: [] };

export const currentDay = routineDayId;
export const canRepeatReward = status => ['declined', 'delivered', 'refunded'].includes(status);
const validId = value => typeof value === 'string' && documentId.test(value);
const string = (value, max) => typeof value === 'string' && value.trim().length > 0 && [...value].length <= max;
const stars = (value, max) => Number.isSafeInteger(value) && value >= 0 && value <= max;
const online = snapshot => !snapshot.metadata.fromCache && !snapshot.metadata.hasPendingWrites;
const ready = (items = []) => ({ status: 'ready', items });
const invitationLifetime = 24 * 60 * 60 * 1000;
// Firestore serves cached snapshots after a single watch-stream failure. Keep the server-confirmed
// routine through a brief interruption instead of resetting the screen, the parent panel and any
// command in flight. A disconnect the browser reports still hides the routine at once (main.js).
export const reconnectGraceMs = 6000;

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

function parseManagedRewards(rows) {
  return rows.flatMap(row => {
    const data = row.data();
    if (!validId(row.id) || !string(data?.name, 120) || !string(data.emoji, 16) ||
        typeof data.description !== 'string' || [...data.description].length > 280 ||
        !stars(data.starCost, 1_000_000) || data.starCost === 0 || typeof data.archived !== 'boolean' ||
        (data.stock != null && !stars(data.stock, 1_000_000))) return [];
    const { name, emoji, description, starCost, stock } = data;
    const archived = data.archived || (typeof data.matchDay === 'string' && data.matchDay < routineDayId());
    return [{ id: row.id, name, emoji, description, starCost, archived, stock: stock ?? undefined }];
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

function watchInvitation(store, address, isCurrent, show, prior) {
  let watching = true;
  let expiration;
  const awaitingServer = setTimeout(() => publish(), 8_000);

  function publish(invitation) {
    if (watching && isCurrent()) show('denied', undefined, invitation);
  }

  const stop = store.watch(['familyInvites', address], snapshot => {
    if (!watching || !isCurrent() || !online(snapshot)) return;
    clearTimeout(awaitingServer);
    clearTimeout(expiration);
    const { id, inviter, parent, createdAt } = snapshot.data() ?? {};
    const remaining = createdAt?.toMillis?.() + invitationLifetime - Date.now();
    if ((prior && (prior.familyId !== snapshot.data()?.familyId || prior.removedAt.toMillis() >= createdAt?.toMillis?.())) ||
        !validId(id) || !string(inviter, 254) || typeof parent !== 'boolean' || !Number.isFinite(remaining) || remaining <= 0) {
      publish();
      return;
    }
    publish({ id, inviter, parent });
    expiration = setTimeout(() => publish(), Math.min(remaining, 2_147_483_647));
  }, () => {
    clearTimeout(awaitingServer);
    clearTimeout(expiration);
    publish();
  });

  return () => {
    watching = false;
    stop();
    clearTimeout(awaitingServer);
    clearTimeout(expiration);
  };
}

// Every listener and its queued callbacks belong to one online family and one login session.
export function watchFamily(store, uid, isCurrent, show, invitationEmail) {
  let open = true;
  let family = null;
  let stopInvite;
  const current = () => open && isCurrent();
  const clearInvitation = () => {
    stopInvite?.();
    stopInvite = undefined;
  };
  const clearFamily = () => {
    const previous = family;
    family = null;
    previous?.stop();
  };
  let lost;
  const confirmed = () => {
    clearTimeout(lost);
    lost = undefined;
  };
  const connectionLost = () => {
    if (lost) return;
    lost = setTimeout(() => {
      lost = undefined;
      if (!current()) return;
      clearFamily();
      clearInvitation();
      show('connecting');
    }, reconnectGraceMs);
  };
  const failure = error => {
    if (!current()) return;
    confirmed();
    clearFamily();
    clearInvitation();
    show(error.code === 'permission-denied' || error.code === 'unauthenticated' ? 'denied' : 'error');
  };
  const stopMember = store.watch(['memberships', uid], snapshot => {
    if (!current()) return;
    if (!online(snapshot) && family) return connectionLost();
    confirmed();
    const membership = snapshot.data();
    if (!online(snapshot) || membership?.active !== true || !validId(membership.familyId)) {
      clearFamily();
      if (online(snapshot) && (!snapshot.exists() || membership?.removedAt) && invitationEmail) {
        if (!stopInvite) {
          show('checking');
          stopInvite = watchInvitation(store, invitationEmail, current, show, membership);
        }
      } else {
        clearInvitation();
        show(!online(snapshot) ? 'connecting' : 'denied');
      }
      return;
    }
    clearInvitation();
    if (family?.id === membership.familyId) return;
    clearFamily();
    show('checking');
    const access = { id: membership.familyId, scope: crypto.randomUUID(), stop: () => {} };
    family = access;
    const connection = { lost: connectionLost, confirmed };
    access.stop = watchRoutine(store, uid, access, () => current() && family === access, show, failure, connection);
  }, failure);
  return () => {
    open = false;
    confirmed();
    stopMember();
    clearFamily();
    clearInvitation();
  };
}

function watchRoutine(store, uid, access, attached, show, failure, connection) {
  const base = ['families', access.id];
  const dayId = currentDay();
  const dayPath = [...base, 'taskDays', dayId];
  const completionWatches = new Map();
  const assignments = new Map();
  const templates = new Map();
  const snapshots = new Map();
  const completions = new Map();
  const requestWatches = new Map();
  const requests = new Map();
  let routine;
  let player;
  let legacyCatalog = loading;
  let managedCatalog = loading;
  let catalog = loading;
  let matches;
  let news = loading;
  let newsHistory = loading;
  let details = new Map();
  let templatesReady = false;
  let snapshotsReady = false;
  let day;
  let dayTimer;

  function publish() {
    if (!attached() || !routine) return;
    const now = Date.now();
    const isToday = dayId === currentDay();
    const legacyOpen = day && now >= day.opensAt && now < day.closesAt;
    const baseline = new Map(routine.tasks.map(task => [task.id, task]));
    const ids = new Set([...baseline.keys(), ...assignments.keys(), ...templates.keys(), ...snapshots.keys()]);
    const tasks = [];
    for (const id of ids) {
      const legacy = assignments.get(id);
      const oldView = baseline.get(id);
      const completion = completions.get(id);
      const hasTemplate = templates.has(id);
      const template = templates.get(id);
      const frozen = snapshots.get(id);
      const due = isRoutineTaskDue(template, dayId);
      if (hasTemplate && !due && !completion?.status) continue;

      const scheduled = frozen ?? (due && !completion?.status ? template : undefined);
      const assignment = scheduled ?? legacy ?? oldView;
      if (!assignment) continue;
      const { name, starValue, emoji, startTime } = assignment;
      const status = completion?.status ?? (scheduled ? undefined : oldView?.status);
      const legacyRetry = completion?.status === 'rejected' && !frozen;
      const legacyAvailable = !!legacy && legacyOpen;
      const opens = hasTemplate ? due && snapshotsReady && (!legacyRetry || legacyAvailable) : legacyAvailable;
      const canSubmit = templatesReady && isToday && opens && completions.has(id) && !['done', 'submitted'].includes(status);
      tasks.push({ id, name, starValue, status, day: canSubmit ? dayId : undefined, completionId: completion?.id,
        ...(isToday && completion?.withdrawal ? { withdrawal: completion.withdrawal } : {}),
        ...(scheduled ? { emoji, startTime } : details.get(id)) });
    }
    const rewards = catalog.status !== 'ready' ? catalog
      : catalog.items.some(item => requests.get(item.id) === 'error') ? failed
      : catalog.items.some(item => !requests.has(item.id)) ? loading
      : ready(catalog.items.flatMap(item => {
        const request = requests.get(item.id);
        if (item.archived && !request) return [];
        const useReceipt = request && (item.archived || !canRepeatReward(request.status));
        const receipt = useReceipt && (request.offer ?? legacyCatalog.items.find(offer => offer.id === item.id));
        return [{ ...item, ...receipt, requested: !!request, requestStatus: request?.status, requestId: request?.requestId }];
      }));
    show('today', {
      scope: access.scope, familyId: access.id, rewards, news, newsHistory, matches,
      today: { ...routine, ...player, tasks }
    });
  }

  function updateCompletionWatches() {
    reconcileWatches(completionWatches, new Set([
      ...assignments.keys(), ...templates.keys(), ...snapshots.keys(),
    ]), watchCompletion);
  }

  const stopPlayer = store.watch([...base, 'views', 'player'], snapshot => {
    if (!attached() || !online(snapshot)) return;
    const data = snapshot.data();
    player = data && string(data.name, 80) ? {
      childName: data.nickname?.trim() || data.name.trim().split(' ')[0], avatar: data.avatar,
    } : undefined;
    publish();
  }, () => { player = undefined; publish(); });

  const stopToday = store.watch([...base, 'views', 'today'], snapshot => {
    if (!attached()) return;
    if (!online(snapshot) && routine) return connection.lost();
    if (online(snapshot)) connection.confirmed();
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
        const withdrawal = status === 'pending' && completion.submittedBy === uid && submissionId.test(completion.submissionId)
          ? { day: dayId, submissionId: completion.submissionId } : undefined;
        completions.set(id, { id: completion?.submissionId,
          status: status === 'approved' ? 'done' : status === 'pending' ? 'submitted' : status, withdrawal });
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
    updateCompletionWatches();
    publish();
  }, () => {
    if (!attached()) return;
    assignments.clear();
    updateCompletionWatches();
    publish();
  });

  function updateSchedule(target, snapshot, parse) {
    if (!attached()) return false;
    target.clear();
    const ready = snapshot && online(snapshot);
    if (ready) {
      for (const row of snapshot.docs) {
        if (validId(row.id)) target.set(row.id, parse(row.data()));
      }
    }
    updateCompletionWatches();
    return Boolean(ready);
  }

  function updateTemplates(snapshot) {
    templatesReady = updateSchedule(templates, snapshot, parseRoutineTask);
    publish();
  }

  function updateSnapshots(snapshot) {
    snapshotsReady = updateSchedule(snapshots, snapshot, scheduledFields);
    publish();
  }

  const stopTemplates = store.watchList([...base, 'routineTasks'], updateTemplates, () => updateTemplates());
  const stopSnapshots = store.watchList([...dayPath, 'scheduledSnapshots'], updateSnapshots, () => updateSnapshots());

  function watchRequest(id, watching) {
    const stop = store.watch([...base, 'rewardRequests', id], snapshot => {
      if (!attached() || !watching() || snapshot.metadata.hasPendingWrites) return;
      if (online(snapshot)) requests.set(id, snapshot.data() ?? null);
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

  function updateRewards() {
    if (!attached()) return;
    const items = new Map([...legacyCatalog.items, ...managedCatalog.items].map(item => [item.id, item]));
    if (legacyCatalog.status === 'error' || managedCatalog.status === 'error') catalog = failed;
    else if (legacyCatalog.status === 'ready' && managedCatalog.status === 'ready') catalog = ready([...items.values()]);
    else catalog = loading;
    reconcileWatches(requestWatches, items.keys(), watchRequest);
    publish();
  }

  const stopRewards = store.watch([...base, 'views', 'rewards'], snapshot => {
    legacyCatalog = online(snapshot) ? ready(parseRewards(snapshot.data())) : loading;
    updateRewards();
  }, () => {
    legacyCatalog = failed;
    updateRewards();
  });
  const stopManagedRewards = store.watchList([...base, 'rewardCatalog'], snapshot => {
    managedCatalog = online(snapshot) ? ready(parseManagedRewards(snapshot.docs)) : loading;
    updateRewards();
  }, () => {
    managedCatalog = failed;
    updateRewards();
  });
  const stopNews = store.watch(['clubFeed', 'current'], snapshot => {
    if (!attached()) return;
    const games = online(snapshot) ? snapshot.data()?.matches : undefined;
    matches = Array.isArray(games) ? games.slice(0, 12).filter(game =>
      string(game?.competition, 90) && string(game.opponent, 90) &&
      typeof game.venue === 'string' && game.venue.length <= 90 &&
      ['home', 'away'].includes(game.side) && ['Atlético', 'ESPN'].includes(game.source) &&
      typeof game.date === 'string' && /^20\d\d-\d\d-\d\d$/.test(game.date) &&
      typeof game.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(game.time)) : undefined;
    news = online(snapshot) ? ready(parseNews(snapshot.data())) : loading;
    publish();
  }, () => {
    matches = undefined;
    news = failed;
    publish();
  });
  const historyUnavailable = () => {
    if (!attached()) return;
    clearTimeout(historyTimer);
    newsHistory = { ...newsHistory, status: 'error' };
    publish();
  };
  const historyTimer = setTimeout(historyUnavailable, 8_000);
  const stopNewsHistory = store.watchNewsHistory(access.id, snapshot => {
    if (!attached() || !online(snapshot)) return;
    clearTimeout(historyTimer);
    const rows = snapshot.docs.flatMap(row => {
      const time = row.data().seenAt;
      return validId(row.id) && Number.isInteger(time?.seconds) && Number.isInteger(time?.nanoseconds)
        ? [[row.id, `${time.seconds}:${time.nanoseconds}`]] : [];
    });
    newsHistory = { ...ready(rows.map(([id]) => id)), seenAt: Object.fromEntries(rows) };
    publish();
  }, historyUnavailable);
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
    clearTimeout(historyTimer);
    for (const stop of [stopPlayer, stopToday, stopDay, stopAssignments, stopTemplates, stopSnapshots, stopRewards, stopManagedRewards,
      stopNews, stopNewsHistory, stopDetails]) stop();
    reconcileWatches(requestWatches, [], watchRequest);
    reconcileWatches(completionWatches, [], watchCompletion);
  };
}
