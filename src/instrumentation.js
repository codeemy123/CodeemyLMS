export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { startClassAutoEndScheduler } = await import('@/lib/server/class-auto-end');
    startClassAutoEndScheduler();
  }
}
