/** Version en ligne : commit Git déployé par Vercel (variable fournie automatiquement), sinon « locale ». */
export function appVersion() {
  const sha = process.env.VERCEL_GIT_COMMIT_SHA;
  return {
    commit: sha ? sha.slice(0, 7) : "locale",
    environment: process.env.VERCEL_ENV ?? "development",
  };
}
