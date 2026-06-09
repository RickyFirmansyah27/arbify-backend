import { GetLeaderboardData } from './leaderboardHelper.js';

export const GetLeaderboard = async () => {
  const data = await GetLeaderboardData();
  return data;
};
