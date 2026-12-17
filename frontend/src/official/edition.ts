// Build-time defaults for the two hosts that share the task and prize editors.
const independent = import.meta.env.MODE === 'craque';
export const defaultTeam = independent ? 'meu time' : 'Galo';
export const backEvent = independent ? 'craque-back' : 'galo-official-back';
