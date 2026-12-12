const saoPauloDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function routineDayId(date = new Date()) {
  return saoPauloDate.format(date);
}

export function routineWeekday(dayId) {
  return new Date(`${dayId}T00:00:00.000Z`).getUTCDay() || 7;
}

export function isRoutineTaskDue(task, dayId) {
  return task?.archived === false && (!task.matchDay || task.matchDay === dayId) && task.weekdays.includes(routineWeekday(dayId));
}

export function scheduledFields(value) {
  if (!value) return null;
  const { name, emoji, startTime, starValue, revision } = value;
  if (typeof name !== 'string' || !name.trim() || [...name].length > 120
    || typeof emoji !== 'string' || !emoji.trim() || [...emoji].length > 16
    || typeof startTime !== 'string' || (startTime !== '' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime))
    || !Number.isInteger(starValue) || starValue < 0 || starValue > 1000
    || !Number.isSafeInteger(revision) || revision < 1) return null;
  return { name, emoji, startTime, starValue, revision };
}

export function parseRoutineTask(value) {
  const fields = scheduledFields(value);
  if (!fields) return null;
  const { weekdays, archived, matchDay } = value;
  if (matchDay !== undefined && (typeof matchDay !== 'string' || !/^20\d\d-\d\d-\d\d$/.test(matchDay)
    || !Number.isFinite(Date.parse(matchDay)) || new Date(matchDay).toISOString().slice(0, 10) !== matchDay)) return null;
  if (typeof archived !== 'boolean' || !Array.isArray(weekdays) || weekdays.length === 0
    || new Set(weekdays).size !== weekdays.length
    || weekdays.some(day => !Number.isInteger(day) || day < 1 || day > 7)) return null;
  return { ...fields, weekdays, archived, ...(matchDay ? {matchDay} : {}) };
}
