/**
 * The desktop's model pair. Temporary until Gnoppix ships: until then any
 * working model is fine and nothing spends time on selection UIs.
 *
 * Deliberate, for two reasons:
 * `custom`/`deepseek-v4.1-flash-1214` is the gateway's Cheaper Inference
 * profile, chosen by the owner for cost (2026-12-27). The picker has been the load-path
 * slow-downer, so chat answers without it; when Gnoppix ships, the model
 * becomes selectable and the default settles on a Gnoppix open-weight base.
 *
 * Mode is separate and always rides the turn: this shape defaults to render, so
 * a desktop turn needs no mode decision. The picker's code stays.
 */
export const DESKTOP_PROVIDER = 'custom';
export const DESKTOP_MODEL = 'deepseek-v4.1-flash-1214';
