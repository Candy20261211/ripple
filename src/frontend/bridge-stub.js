// local self-check: pretend we're not inside the Forge iframe
export const view = {
  getContext: async () => {
    throw new Error('dev-shim: no forge context');
  },
};
export const invoke = async () => {
  throw new Error('dev-shim: no forge bridge');
};
