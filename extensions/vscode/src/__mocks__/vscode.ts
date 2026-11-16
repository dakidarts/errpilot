export const extensions = {
  getExtension: () => ({
    packageJSON: {
      version: '0.1.0',
    },
  }),
};

export const window = {
  showInformationMessage: jest.fn(),
  showQuickPick: jest.fn(),
  showSaveDialog: jest.fn(),
};

export const workspace = {
  fs: {
    writeFile: jest.fn(),
  },
  getConfiguration: jest.fn(() => ({
    get: (_key: string, fallback?: unknown) => fallback,
    update: jest.fn(async () => undefined),
  })),
};

export const ConfigurationTarget = {
  Global: 1,
  Workspace: 2,
};

export const Uri = {
  file: (fsPath: string) => ({ fsPath }),
};
