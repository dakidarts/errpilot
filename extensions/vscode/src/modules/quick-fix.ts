import * as vscode from 'vscode';

interface QuickFixPattern {
  name: string;
  description: string;
  pattern: RegExp;
  fix: (match: RegExpMatchArray, document: vscode.TextDocument, range: vscode.Range) => vscode.CodeAction | null;
}

const QUICK_FIX_PATTERNS: QuickFixPattern[] = [
  {
    name: 'Missing semicolon',
    description: 'Add missing semicolon',
    pattern: /(?:Missing semicolon|Unterminated statement|Expected ;)/i,
    fix: (match, document, range) => {
      const line = document.lineAt(range.start.line);
      const edit = new vscode.WorkspaceEdit();
      edit.insert(document.uri, new vscode.Position(range.start.line, line.text.length), ';');
      const action = new vscode.CodeAction('Add missing semicolon', vscode.CodeActionKind.QuickFix);
      action.edit = edit;
      action.diagnostics = [createDiagnostic(range, match[0])];
      return action;
    },
  },
  {
    name: 'Undefined variable',
    description: 'Suggest importing missing variable',
    pattern: /(?:Cannot find name|Undefined variable|is not defined)/i,
    fix: (match, document, range) => {
      const action = new vscode.CodeAction('Analyze with ErrPilot', vscode.CodeActionKind.QuickFix);
      action.command = {
        command: 'errpilot.analyzeSelection',
        title: 'Analyze with ErrPilot',
      };
      action.diagnostics = [createDiagnostic(range, match[0])];
      return action;
    },
  },
  {
    name: 'Type mismatch',
    description: 'Analyze type error',
    pattern: /(?:Type .* is not assignable|Type mismatch|Expected .* but found)/i,
    fix: (match, document, range) => {
      const action = new vscode.CodeAction('Analyze type error with ErrPilot', vscode.CodeActionKind.QuickFix);
      action.command = {
        command: 'errpilot.analyzeSelection',
        title: 'Analyze with ErrPilot',
      };
      action.diagnostics = [createDiagnostic(range, match[0])];
      return action;
    },
  },
  {
    name: 'Missing import',
    description: 'Suggest adding import',
    pattern: /(?:Cannot find module|Module not found|Unable to resolve path)/i,
    fix: (match, document, range) => {
      const action = new vscode.CodeAction('Analyze missing import with ErrPilot', vscode.CodeActionKind.QuickFix);
      action.command = {
        command: 'errpilot.analyzeSelection',
        title: 'Analyze with ErrPilot',
      };
      action.diagnostics = [createDiagnostic(range, match[0])];
      return action;
    },
  },
  {
    name: 'Syntax error',
    description: 'Analyze syntax error',
    pattern: /(?:Unexpected token|SyntaxError|Parse error|Invalid syntax)/i,
    fix: (match, document, range) => {
      const action = new vscode.CodeAction('Fix syntax with ErrPilot', vscode.CodeActionKind.QuickFix);
      action.command = {
        command: 'errpilot.fixWithErrpilot',
        title: 'Fix with ErrPilot',
      };
      action.diagnostics = [createDiagnostic(range, match[0])];
      return action;
    },
  },
  {
    name: 'Unused variable',
    description: 'Remove unused variable',
    pattern: /(?:is declared but never used|Unused variable|is assigned a value but never used)/i,
    fix: (match, document, range) => {
      const line = document.lineAt(range.start.line);
      const edit = new vscode.WorkspaceEdit();
      edit.delete(document.uri, line.rangeIncludingLineBreak);
      const action = new vscode.CodeAction('Remove unused variable', vscode.CodeActionKind.QuickFix);
      action.edit = edit;
      action.isPreferred = true;
      action.diagnostics = [createDiagnostic(range, match[0])];
      return action;
    },
  },
  {
    name: 'Deprecated API',
    description: 'Suggest modern alternative',
    pattern: /(?:is deprecated|Deprecated|Use .* instead)/i,
    fix: (match, document, range) => {
      const action = new vscode.CodeAction('Analyze deprecated API with ErrPilot', vscode.CodeActionKind.QuickFix);
      action.command = {
        command: 'errpilot.analyzeSelection',
        title: 'Analyze with ErrPilot',
      };
      action.diagnostics = [createDiagnostic(range, match[0])];
      return action;
    },
  },
  {
    name: 'Promise handling',
    description: 'Suggest proper promise handling',
    pattern: /(?:Promise.*not awaited|Unhandled promise|Missing await)/i,
    fix: (match, document, range) => {
      const action = new vscode.CodeAction('Analyze promise issue with ErrPilot', vscode.CodeActionKind.QuickFix);
      action.command = {
        command: 'errpilot.analyzeSelection',
        title: 'Analyze with ErrPilot',
      };
      action.diagnostics = [createDiagnostic(range, match[0])];
      return action;
    },
  },
];

function createDiagnostic(range: vscode.Range, message: string): vscode.Diagnostic {
  return new vscode.Diagnostic(range, message, vscode.DiagnosticSeverity.Warning);
}

export class ErrPilotQuickFixProvider implements vscode.CodeActionProvider {
  public static readonly providedCodeActionKinds = [vscode.CodeActionKind.QuickFix];

  provideCodeActions(
    document: vscode.TextDocument,
    range: vscode.Range | vscode.Selection,
    context: vscode.CodeActionContext
  ): vscode.CodeAction[] {
    const actions: vscode.CodeAction[] = [];

    for (const diagnostic of context.diagnostics) {
      const message = diagnostic.message;

      for (const pattern of QUICK_FIX_PATTERNS) {
        const match = message.match(pattern.pattern);
        if (match) {
          const action = pattern.fix(match, document, diagnostic.range);
          if (action) {
            actions.push(action);
          }
        }
      }
    }

    // Always offer ErrPilot analysis as a fallback
    if (context.diagnostics.length > 0) {
      const analyzeAction = new vscode.CodeAction('Analyze with ErrPilot', vscode.CodeActionKind.QuickFix);
      analyzeAction.command = {
        command: 'errpilot.analyzeSelection',
        title: 'Analyze with ErrPilot',
      };
      analyzeAction.diagnostics = [...context.diagnostics];
      actions.push(analyzeAction);
    }

    return actions;
  }
}

export function registerQuickFixProvider(context: vscode.ExtensionContext) {
  const provider = new ErrPilotQuickFixProvider();
  context.subscriptions.push(
    vscode.languages.registerCodeActionsProvider(
      { scheme: 'file' },
      provider,
      { providedCodeActionKinds: ErrPilotQuickFixProvider.providedCodeActionKinds }
    )
  );
}
