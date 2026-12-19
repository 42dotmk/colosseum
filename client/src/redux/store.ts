import { configureStore } from '@reduxjs/toolkit';

export const store = configureStore({
  // Placeholder slice: an empty reducer map makes RootState collapse to `any`.
  reducer: { app: (state: Record<string, never> = {}) => state },
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
