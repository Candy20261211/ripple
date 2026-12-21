// self-check only: inside the Forge iframe, but the resolver refuses
export const view = {
  getContext: async () => ({ extension: { issue: { key: 'PAY-142' }, project: { key: 'PAY' } } }),
};
export const invoke = async () => {
  throw new Error('resolver exploded: 500');
};
