/**
 * Mock-data flag.
 *
 * Mock data is a development convenience only. A release bundle must never render
 * synthetic clinical data, so the environment flag is ignored outside __DEV__.
 * Release builds therefore always talk to the Medicuria gateway and fail closed
 * (visible error) rather than silently showing invented patients, labs or stock.
 */
export const USE_MOCKS = __DEV__ && process.env.EXPO_PUBLIC_USE_MOCKS === '1';
