jest.mock('vscode', () => ({
  MarkdownString: jest.fn().mockImplementation(() => ({
    appendMarkdown: jest.fn(),
    appendText: jest.fn(),
  })),
}));

import * as vscode from 'vscode';
import { createFixHoverMarkdown } from '../modules/fix-hover';

describe('fix hover markdown', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('escapes diagnostic text and only trusts ErrPilot’s fix command', () => {
    const diagnostic = '[Run](command:workbench.action.terminal.new) <img src=x onerror=alert(1)>';
    const range = {
      start: { line: 2, character: 3 },
      end: { line: 2, character: 9 },
    } as vscode.Range;

    const markdown = createFixHoverMarkdown(diagnostic, range);
    const instance = (vscode.MarkdownString as unknown as jest.Mock).mock.results[0].value;

    expect(instance.appendText).toHaveBeenCalledWith(diagnostic);
    expect(instance.appendMarkdown).toHaveBeenNthCalledWith(2,
      expect.stringContaining('[Fix with ErrPilot](command:errpilot.fixWithErrpilot?%5B')
    );
    expect(markdown.isTrusted).toEqual({ enabledCommands: ['errpilot.fixWithErrpilot'] });
  });
});
