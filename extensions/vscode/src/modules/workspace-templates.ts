import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';

export interface WorkspaceTemplate {
  name: string;
  description: string;
  category: 'node' | 'python' | 'go' | 'rust' | 'java' | 'web' | 'docker' | 'custom';
  files: Array<{
    path: string;
    content: string;
    language: string;
  }>;
  settings: Record<string, unknown>;
  extensions: string[];
  tasks: Array<{
    label: string;
    command: string;
    type: string;
  }>;
}

function getTemplatesDir(): string {
  return path.join(__dirname, 'templates');
}

function getWorkspaceTemplatesDir(): string | undefined {
  const workspaceFolders = vscode.workspace.workspaceFolders;
  if (!workspaceFolders || workspaceFolders.length === 0) {
    return undefined;
  }
  return path.join(workspaceFolders[0].uri.fsPath, '.errpilot/templates');
}

export function getBuiltinTemplates(): WorkspaceTemplate[] {
  return [
    {
      name: 'Node.js Express',
      description: 'Express.js API server with TypeScript',
      category: 'node',
      files: [
        {
          path: 'src/index.ts',
          content: `import express from 'express';

const app = express();
const port = process.env.PORT || 3000;

app.use(express.json());

app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.listen(port, () => {
  console.log(\`Server running on port \${port}\`);
});
`,
          language: 'typescript',
        },
        {
          path: 'package.json',
          content: `{
  "name": "express-api",
  "version": "1.0.0",
  "main": "dist/index.js",
  "scripts": {
    "dev": "ts-node src/index.ts",
    "build": "tsc",
    "start": "node dist/index.js"
  },
  "dependencies": {
    "express": "^4.18.0"
  },
  "devDependencies": {
    "@types/express": "^4.17.0",
    "typescript": "^5.0.0",
    "ts-node": "^10.9.0"
  }
}
`,
          language: 'json',
        },
        {
          path: 'tsconfig.json',
          content: `{
  "compilerOptions": {
    "target": "ES2020",
    "module": "commonjs",
    "outDir": "./dist",
    "rootDir": "./src",
    "strict": true,
    "esModuleInterop": true
  }
}
`,
          language: 'json',
        },
      ],
      settings: {
        'typescript.tsdk': 'node_modules/typescript/lib',
      },
      extensions: ['dbaeumer.vscode-eslint', 'esbenp.prettier-vscode'],
      tasks: [
        { label: 'build', command: 'npm run build', type: 'shell' },
        { label: 'dev', command: 'npm run dev', type: 'shell' },
      ],
    },
    {
      name: 'Python FastAPI',
      description: 'FastAPI web framework with async support',
      category: 'python',
      files: [
        {
          path: 'main.py',
          content: `from fastapi import FastAPI
from datetime import datetime

app = FastAPI()

@app.get("/health")
async def health_check():
    return {"status": "ok", "timestamp": datetime.now().isoformat()}

@app.get("/items/{item_id}")
async def get_item(item_id: int):
    return {"item_id": item_id, "name": f"Item {item_id}"}
`,
          language: 'python',
        },
        {
          path: 'requirements.txt',
          content: `fastapi==0.104.0
uvicorn==0.24.0
pydantic==2.5.0
`,
          language: 'plaintext',
        },
        {
          path: 'README.md',
          content: `# FastAPI Project

## Setup
\`\`\`bash
pip install -r requirements.txt
uvicorn main:app --reload
\`\`\`

## API
- GET /health - Health check
- GET /items/{item_id} - Get item by ID
`,
          language: 'markdown',
        },
      ],
      settings: {
        'python.defaultInterpreterPath': '${workspaceFolder}/.venv/bin/python',
      },
      extensions: ['ms-python.python', 'ms-python.vscode-pylance'],
      tasks: [
        { label: 'run', command: 'uvicorn main:app --reload', type: 'shell' },
      ],
    },
    {
      name: 'Go HTTP Server',
      description: 'Go HTTP server with standard library',
      category: 'go',
      files: [
        {
          path: 'main.go',
          content: `package main

import (
	"encoding/json"
	"log"
	"net/http"
	"time"
)

func healthHandler(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"status":    "ok",
		"timestamp": time.Now().Format(time.RFC3339),
	})
}

func main() {
	http.HandleFunc("/health", healthHandler)
	log.Println("Server starting on :8080")
	log.Fatal(http.ListenAndServe(":8080", nil))
}
`,
          language: 'go',
        },
        {
          path: 'go.mod',
          content: `module example.com/server

go 1.21
`,
          language: 'plaintext',
        },
      ],
      settings: {
        'go.useLanguageServer': true,
      },
      extensions: ['golang.go'],
      tasks: [
        { label: 'run', command: 'go run main.go', type: 'shell' },
        { label: 'build', command: 'go build -o server', type: 'shell' },
      ],
    },
    {
      name: 'Rust CLI',
      description: 'Rust command-line application',
      category: 'rust',
      files: [
        {
          path: 'src/main.rs',
          content: `use std::env;

fn main() {
    let args: Vec<String> = env::args().collect();
    
    if args.len() < 2 {
        println!("Usage: {} <command>", args[0]);
        return;
    }

    match args[1].as_str() {
        "hello" => println!("Hello from Rust!"),
        "version" => println!("v0.1.0"),
        _ => println!("Unknown command: {}", args[1]),
    }
}
`,
          language: 'rust',
        },
        {
          path: 'Cargo.toml',
          content: `[package]
name = "cli-app"
version = "0.1.0"
edition = "2021"

[dependencies]
`,
          language: 'toml',
        },
      ],
      settings: {
        'rust-analyzer.checkOnSave.command': 'clippy',
      },
      extensions: ['rust-lang.rust-analyzer'],
      tasks: [
        { label: 'run', command: 'cargo run', type: 'shell' },
        { label: 'build', command: 'cargo build', type: 'shell' },
      ],
    },
    {
      name: 'Docker Compose',
      description: 'Docker Compose setup with web and database',
      category: 'docker',
      files: [
        {
          path: 'docker-compose.yml',
          content: `version: '3.8'

services:
  web:
    build: .
    ports:
      - "3000:3000"
    environment:
      - DATABASE_URL=postgres://postgres:postgres@db:5432/app
    depends_on:
      - db

  db:
    image: postgres:15
    environment:
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
      POSTGRES_DB: app
    volumes:
      - postgres_data:/var/lib/postgresql/data

volumes:
  postgres_data:
`,
          language: 'yaml',
        },
        {
          path: 'Dockerfile',
          content: `FROM node:20-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --only=production

COPY . .

EXPOSE 3000

CMD ["node", "src/index.js"]
`,
          language: 'dockerfile',
        },
        {
          path: '.dockerignore',
          content: `node_modules
npm-debug.log
.git
.env
`,
          language: 'plaintext',
        },
      ],
      settings: {},
      extensions: ['ms-azuretools.vscode-docker'],
      tasks: [
        { label: 'up', command: 'docker-compose up -d', type: 'shell' },
        { label: 'down', command: 'docker-compose down', type: 'shell' },
      ],
    },
    {
      name: 'React TypeScript',
      description: 'React app with TypeScript and Vite',
      category: 'web',
      files: [
        {
          path: 'src/main.tsx',
          content: `import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
`,
          language: 'typescript',
        },
        {
          path: 'src/App.tsx',
          content: `import { useState } from 'react';

function App() {
  const [count, setCount] = useState(0);

  return (
    <div>
      <h1>Vite + React + TypeScript</h1>
      <button onClick={() => setCount((c) => c + 1)}>
        Count: {count}
      </button>
    </div>
  );
}

export default App;
`,
          language: 'typescript',
        },
        {
          path: 'index.html',
          content: `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>React App</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`,
          language: 'html',
        },
        {
          path: 'vite.config.ts',
          content: `import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
});
`,
          language: 'typescript',
        },
        {
          path: 'package.json',
          content: `{
  "name": "react-app",
  "private": true,
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc && vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "react": "^18.2.0",
    "react-dom": "^18.2.0"
  },
  "devDependencies": {
    "@types/react": "^18.2.0",
    "@types/react-dom": "^18.2.0",
    "@vitejs/plugin-react": "^4.2.0",
    "typescript": "^5.3.0",
    "vite": "^5.0.0"
  }
}
`,
          language: 'json',
        },
      ],
      settings: {
        'typescript.tsdk': 'node_modules/typescript/lib',
      },
      extensions: ['dbaeumer.vscode-eslint', 'esbenp.prettier-vscode'],
      tasks: [
        { label: 'dev', command: 'npm run dev', type: 'shell' },
        { label: 'build', command: 'npm run build', type: 'shell' },
      ],
    },
  ];
}

export async function applyWorkspaceTemplate(template: WorkspaceTemplate): Promise<void> {
  const workspaceFolders = vscode.workspace.workspaceFolders;
  if (!workspaceFolders || workspaceFolders.length === 0) {
    void vscode.window.showErrorMessage('No workspace folder open.');
    return;
  }

  const workspaceRoot = workspaceFolders[0].uri.fsPath;

  const confirm = await vscode.window.showWarningMessage(
    `Apply "${template.name}" template to workspace? This will create ${template.files.length} files.`,
    'Apply',
    'Cancel'
  );

  if (confirm !== 'Apply') return;

  let createdFiles = 0;

  for (const file of template.files) {
    const filePath = path.join(workspaceRoot, file.path);
    const dir = path.dirname(filePath);

    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    if (fs.existsSync(filePath)) {
      const overwrite = await vscode.window.showWarningMessage(
        `File ${file.path} already exists. Overwrite?`,
        'Overwrite',
        'Skip',
        'Cancel'
      );

      if (overwrite === 'Cancel') return;
      if (overwrite === 'Skip') continue;
    }

    fs.writeFileSync(filePath, file.content, 'utf8');
    createdFiles++;
  }

  if (template.extensions.length > 0) {
    const missingExtensions = template.extensions.filter(
      (ext) => !vscode.extensions.getExtension(ext)
    );

    if (missingExtensions.length > 0) {
      const install = await vscode.window.showInformationMessage(
        `Template recommends ${missingExtensions.length} extension(s). Install now?`,
        'Install',
        'Later'
      );

      if (install === 'Install') {
        for (const ext of missingExtensions) {
          await vscode.commands.executeCommand('workbench.extensions.installExtension', ext);
        }
      }
    }
  }

  void vscode.window.showInformationMessage(
    `Template "${template.name}" applied. Created ${createdFiles} file(s).`
  );
}

export async function showWorkspaceTemplates(): Promise<void> {
  const templates = getBuiltinTemplates();

  const categories = Array.from(new Set(templates.map((t) => t.category))).sort();

  const categoryItems: Array<{ label: string; description: string; category: string }> = categories.map((cat) => ({
    label: `$(folder) ${cat}`,
    description: `${templates.filter((t) => t.category === cat).length} templates`,
    category: cat,
  }));

  categoryItems.push({
    label: '$(list-flat) Show All Templates',
    description: `${templates.length} templates total`,
    category: 'all',
  });

  const selectedCategory = await vscode.window.showQuickPick(categoryItems, {
    placeHolder: 'Browse workspace templates by category',
  });

  if (!selectedCategory) return;

  const filtered =
    selectedCategory.category === 'all'
      ? templates
      : templates.filter((t) => t.category === selectedCategory.category);

  const templateItems = filtered.map((t) => ({
    label: `$(file-code) ${t.name}`,
    description: t.category,
    detail: `${t.files.length} files • ${t.extensions.length} extensions`,
    template: t,
  }));

  const selectedTemplate = await vscode.window.showQuickPick(templateItems, {
    placeHolder: `Select ${selectedCategory.category === 'all' ? '' : selectedCategory.category + ' '}template to apply`,
  });

  if (selectedTemplate) {
    await applyWorkspaceTemplate(selectedTemplate.template);
  }
}

export async function createCustomTemplate(): Promise<void> {
  const name = await vscode.window.showInputBox({
    prompt: 'Template name',
    placeHolder: 'e.g., My Custom Template',
    validateInput: (value) => (!value || !value.trim() ? 'Name is required' : null),
  });

  if (!name) return;

  const description = await vscode.window.showInputBox({
    prompt: 'Description',
    placeHolder: 'Brief description of the template',
  });

  if (description === undefined) return;

  const category = await vscode.window.showQuickPick(
    ['node', 'python', 'go', 'rust', 'java', 'web', 'docker', 'custom'].map((cat) => ({
      label: cat,
      description: `${cat} template`,
    })),
    { placeHolder: 'Select category' }
  );

  if (!category) return;

  const templatesDir = getWorkspaceTemplatesDir();
  if (!templatesDir) {
    void vscode.window.showErrorMessage('No workspace folder open.');
    return;
  }

  if (!fs.existsSync(templatesDir)) {
    fs.mkdirSync(templatesDir, { recursive: true });
  }

  const template: WorkspaceTemplate = {
    name,
    description: description || 'Custom template',
    category: category.label as WorkspaceTemplate['category'],
    files: [],
    settings: {},
    extensions: [],
    tasks: [],
  };

  const filename = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.json';
  const filePath = path.join(templatesDir, filename);

  fs.writeFileSync(filePath, JSON.stringify(template, null, 2), 'utf8');

  void vscode.window.showInformationMessage(`Custom template "${name}" created. Edit the file to add files and settings.`);
}
