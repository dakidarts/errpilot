import * as vscode from 'vscode';

export interface OnboardingStep {
  id: string;
  title: string;
  description: string;
  action?: {
    label: string;
    command: string;
    detail?: string;
  };
  skipable?: boolean;
}

const ONBOARDING_STEPS: OnboardingStep[] = [
  {
    id: 'welcome',
    title: 'Welcome to ErrPilot! 🚀',
    description: 'Your self-healing runtime incident responder inside VS Code. Let\'s get you set up in 2 minutes.',
    skipable: false,
  },
  {
    id: 'provider',
    title: 'Configure AI Provider',
    description: 'ErrPilot needs an AI provider to analyze errors and generate fixes. You can use Ollama (local), OpenAI, Anthropic, or any OpenAI-compatible provider.',
    action: {
      label: 'Configure Provider',
      command: 'errpilot.openSettings',
      detail: 'Opens settings to configure your AI provider',
    },
    skipable: false,
  },
  {
    id: 'analyze',
    title: 'Analyze Your First Error',
    description: 'Select any error message or stack trace in your editor and run "Analyze Selection" to see ErrPilot in action.',
    action: {
      label: 'Analyze Selection',
      command: 'errpilot.analyzeSelection',
      detail: 'Analyze selected text with AI',
    },
    skipable: true,
  },
  {
    id: 'fix',
    title: 'Generate Fixes',
    description: 'ErrPilot can propose fixes for your code. Run "Fix with ErrPilot" on any file to generate a diff preview.',
    action: {
      label: 'Fix with ErrPilot',
      command: 'errpilot.fixWithErrpilot',
      detail: 'Generate fixes for the current file',
    },
    skipable: true,
  },
  {
    id: 'runtime',
    title: 'Runtime Monitoring',
    description: 'Start the runtime pilot to monitor your application for errors in real-time. ErrPilot will cluster and analyze incidents automatically.',
    action: {
      label: 'Start Pilot',
      command: 'errpilot.pilotStart',
      detail: 'Start runtime error monitoring',
    },
    skipable: true,
  },
  {
    id: 'self-heal',
    title: 'Self-Healing (Optional)',
    description: 'Enable self-healing to automatically apply fixes and validate them. This creates a closed loop of detect-fix-validate.',
    action: {
      label: 'Enable Self-Heal',
      command: 'workbench.action.openSettings',
      detail: 'Search for "errpilot.selfHealEnabled" in settings',
    },
    skipable: true,
  },
  {
    id: 'workflow',
    title: 'Quick Workflow Access',
    description: 'Use the command palette (Cmd/Ctrl+Shift+P) and type "ErrPilot: Quick Workflow" to access all commands in one place.',
    action: {
      label: 'Open Quick Workflow',
      command: 'errpilot.quickWorkflow',
      detail: 'Browse all ErrPilot workflows',
    },
    skipable: true,
  },
  {
    id: 'complete',
    title: 'You\'re All Set! 🎉',
    description: 'ErrPilot is ready to help you debug faster. Check out the documentation for advanced features like MCP integration, RAG, and team memory.',
    action: {
      label: 'View Documentation',
      command: 'vscode.open',
      detail: 'https://github.com/dakidarts/errpilot',
    },
    skipable: false,
  },
];

const ONBOARDING_COMPLETE_KEY = 'errpilot.onboardingComplete';

export async function startOnboarding(context: vscode.ExtensionContext) {
  const isComplete = context.globalState.get<boolean>(ONBOARDING_COMPLETE_KEY, false);
  if (isComplete) {
    return;
  }

  for (let i = 0; i < ONBOARDING_STEPS.length; i++) {
    const step = ONBOARDING_STEPS[i];
    const progress = `Step ${i + 1}/${ONBOARDING_STEPS.length}`;

    const items: vscode.MessageItem[] = [];
    if (step.action) {
      items.push({ title: step.action.label });
    }
    if (step.skipable) {
      items.push({ title: 'Skip' });
    }
    if (i < ONBOARDING_STEPS.length - 1) {
      items.push({ title: 'Next' });
    } else {
      items.push({ title: 'Finish' });
    }

    const selection = await vscode.window.showInformationMessage(
      `${progress}: ${step.title}\n\n${step.description}`,
      { modal: true },
      ...items
    );

    if (!selection) {
      break;
    }

    if (selection.title === 'Skip') {
      continue;
    }

    if (selection.title === 'Next' || selection.title === 'Finish') {
      if (i === ONBOARDING_STEPS.length - 1) {
        await context.globalState.update(ONBOARDING_COMPLETE_KEY, true);
        void vscode.window.showInformationMessage('Onboarding complete! Enjoy ErrPilot.');
      }
      continue;
    }

    if (step.action) {
      if (step.action.command === 'vscode.open') {
        void vscode.env.openExternal(vscode.Uri.parse(step.action.detail || ''));
      } else if (step.action.command === 'workbench.action.openSettings') {
        void vscode.commands.executeCommand('workbench.action.openSettings', 'errpilot.selfHealEnabled');
      } else {
        void vscode.commands.executeCommand(step.action.command);
      }
    }

    if (i === ONBOARDING_STEPS.length - 1) {
      await context.globalState.update(ONBOARDING_COMPLETE_KEY, true);
      void vscode.window.showInformationMessage('Onboarding complete! Enjoy ErrPilot.');
    }
  }
}

export async function resetOnboarding(context: vscode.ExtensionContext) {
  await context.globalState.update(ONBOARDING_COMPLETE_KEY, false);
  void vscode.window.showInformationMessage('Onboarding reset. Run "ErrPilot: Start Onboarding" to restart.');
}

export function showOnboardingQuickPick(context: vscode.ExtensionContext) {
  const items = ONBOARDING_STEPS.map((step, index) => ({
    label: `${index + 1}. ${step.title}`,
    description: step.description.slice(0, 60) + (step.description.length > 60 ? '...' : ''),
    step,
  }));

  vscode.window.showQuickPick(items, {
    placeHolder: 'ErrPilot Onboarding - Select a topic',
  }).then((selected) => {
    if (selected) {
      void vscode.window.showInformationMessage(
        `${selected.step.title}\n\n${selected.step.description}`,
        { modal: true }
      );
    }
  });
}
