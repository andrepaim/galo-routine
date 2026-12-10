'use strict';

const DEFAULT_SETTINGS = {
      rewardThresholdPercent: 80,
      penaltyThresholdPercent: 50,
      rewardDescription: 'Parabéns! 🏆',
      penaltyDescription: 'Vamos melhorar!',
      periodType: 'weekly',
      periodStartDay: 0,
      autoRollPeriods: true,
      onTimeBonusEnabled: true,
      onTimeBonusStars: 1,
      perfectDayBonusEnabled: true,
      perfectDayBonusStars: 3,
      earlyFinishBonusEnabled: false,
      earlyFinishBonusStars: 2,
      earlyFinishCutoff: '12:00',
      streakFreezeCost: 5,
      maxStreakFreezesPerPeriod: 1,
      taskReminderLeadMinutes: 5,
      morningNotificationTime: '07:00',
      quietHoursStart: '21:00',
      quietHoursEnd: '07:00',
      notificationsEnabled: {
        taskStarting: true, morningSummary: true, streakReminder: true,
        taskApproved: true, goalMilestone: true, pendingApprovals: true,
        periodEnding: true, streakAtRisk: true,
      },
};

function settingsFor(family) {
  return { ...DEFAULT_SETTINGS, ...JSON.parse(family.settings || '{}') };
}

module.exports = { DEFAULT_SETTINGS, settingsFor };
