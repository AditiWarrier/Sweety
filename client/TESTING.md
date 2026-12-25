# Frontend tests

Use Node.js 24.15 or newer in the 24.x line (verified with 24.24). From the repository root on a fresh checkout, install the locked dependencies including development tools and run the suite.

```powershell
Set-Location client
npm ci --include=dev --ignore-scripts
npm test
```

For interactive development run `npm run test:watch`. Press `q` to quit. To run a single file use, for example, `npm test -- test/diary.test.jsx`.

## Scope

Vitest merges the Vite configuration in a separate test config. React Testing Library renders the application routes inside a memory router with the real authentication provider. Tests use accessible queries and user-event. Date inputs also use change events where jsdom lacks a native date picker.

The test helper replaces the Sweety Axios instance's transport. Fixtures answer requests with synthetic data and simulate failures or pending responses. Unknown requests fail the test. No local environment file, network service, live account, database, Redis or worker is required. The test session payload only exercises client expiry handling. It cannot authenticate to the server.

The suite covers login, registration, session recovery, role navigation, reading dialogs and validation, diary refresh, history pagination, report summaries, trends and doctor permissions in the interface. The clock is fixed for reproducible calendar assertions. Tests clean up the DOM, storage, adapter, clock and global stubs between cases.

## Integration boundaries

The chart test supplies a fixed content size and a ResizeObserver stub to mount Recharts in jsdom. Use a real browser for chart geometry, tooltips, responsive layouts, native dialog behavior and scroll stability. Use the separate server integration suite for JWT verification, ownership and role enforcement, SQL aggregation, persistence, Redis and BullMQ. Run browser regression checks against disposable services with synthetic accounts.
