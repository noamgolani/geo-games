export const stringify = (state: App.PageState) => `[${JSON.stringify(state)}]`;
export const parse = (text: string): App.PageState => JSON.parse(text)[0];
