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
};

export const Uri = {
  file: (fsPath: string) => ({ fsPath }),
};
