/**
 * Language & framework auto-detector.
 * Analyzes error text patterns to identify the source language/framework.
 */

const LANGUAGE_PATTERNS = [
  {
    language: 'python',
    patterns: [
      /Traceback \(most recent call last\)/i,
      /File ".*\.py", line \d+/i,
      /^\w*Error:/m,
      /^\w*Warning:/m,
      /ModuleNotFoundError/,
      /IndentationError/,
      /SyntaxError/,
      /NameError/,
      /AttributeError/,
      /ImportError/,
    ],
    frameworks: [
      { name: 'django', patterns: [/django\./i, /manage\.py/i, /views\.py/i, /models\.py/i] },
      { name: 'flask', patterns: [/flask\./i, /werkzeug/i] },
      { name: 'fastapi', patterns: [/fastapi/i, /uvicorn/i, /starlette/i] },
      { name: 'pytest', patterns: [/pytest/i, /FAILED.*\.py::/] },
    ],
  },
  {
    language: 'javascript',
    patterns: [
      /ReferenceError:/,
      /TypeError:.*is not a function/,
      /TypeError:.*is not defined/,
      /SyntaxError:.*Unexpected token/,
      /at Object\.<anonymous>/,
      /at Module\._compile/,
      /\.js:\d+:\d+/,
      /ERR_MODULE_NOT_FOUND/,
      /Cannot find module/,
    ],
    frameworks: [
      { name: 'react', patterns: [/react/i, /jsx/i, /component/i, /useState/i] },
      { name: 'nextjs', patterns: [/next/i, /getServerSideProps/i, /getStaticProps/i] },
      { name: 'express', patterns: [/express/i, /middleware/i, /router/i] },
      { name: 'node', patterns: [/node:/i, /at Module/i, /node_modules/] },
    ],
  },
  {
    language: 'typescript',
    patterns: [
      /\.ts:\d+:\d+/,
      /TS\d{4}:/,
      /error TS\d+/,
      /Type .* is not assignable to type/,
      /Property .* does not exist on type/,
    ],
    frameworks: [
      { name: 'angular', patterns: [/angular/i, /@Component/i] },
      { name: 'nestjs', patterns: [/nestjs/i, /@Injectable/i] },
    ],
  },
  {
    language: 'php',
    patterns: [
      /PHP Fatal error:/i,
      /PHP Parse error:/i,
      /PHP Warning:/i,
      /PHP Notice:/i,
      /in .*\.php on line \d+/i,
      /Stack trace:/i,
    ],
    frameworks: [
      { name: 'laravel', patterns: [/laravel/i, /Illuminate\\/i] },
      { name: 'symfony', patterns: [/symfony/i] },
      { name: 'wordpress', patterns: [/wp-content/i, /wp-includes/i] },
    ],
  },
  {
    language: 'csharp',
    patterns: [
      /System\.[A-Za-z]+Exception/,
      /Unhandled Exception/i,
      /at .+ in .+\.cs:line \d+/,
      /\bCS\d{4}\b/,
    ],
    frameworks: [
      { name: 'dotnet', patterns: [/\.NET/i, /dotnet/i] },
      { name: 'aspnet', patterns: [/ASP\.NET/i, /Microsoft\.AspNetCore/i] },
    ],
  },
  {
    language: 'ruby',
    patterns: [
      /NoMethodError/,
      /NameError/,
      /ArgumentError/,
      /SyntaxError/,
      /from .*\.rb:\d+/,
      /ruby \d+\.\d+/i,
    ],
    frameworks: [
      { name: 'rails', patterns: [/rails/i, /activerecord/i] },
    ],
  },
  {
    language: 'rust',
    patterns: [
      /error\[E\d{4}\]/,
      /error: aborting due to/,
      /cannot borrow .* as mutable/,
      /lifetime .* required/,
      /lifetime may not live long enough/,
      /does not live long enough/,
      /move occurs because/,
      /borrowed value does not live long enough/,
      /missing lifetime specifier/,
      /cargo/i,
      /rustc/i,
    ],
    frameworks: [
      { name: 'actix', patterns: [/actix/i] },
      { name: 'tokio', patterns: [/tokio/i] },
    ],
  },
  {
    language: 'go',
    patterns: [
      /panic:/,
      /goroutine \d+/,
      /runtime error:/,
      /\.go:\d+/,
      /undefined:.*\w+/,
      /cannot use .* as .* in/,
      /imported and not used/,
      /declared but not used/,
      /go build/i,
      /go run/i,
    ],
    frameworks: [
      { name: 'gin', patterns: [/gin\./i, /gin-gonic/i] },
      { name: 'echo', patterns: [/echo\./i, /labstack/i] },
    ],
  },
  {
    language: 'java',
    patterns: [
      /Exception in thread/,
      /at .*\(.*\.java:\d+\)/,
      /NullPointerException/,
      /ClassNotFoundException/,
      /\.java:\d+/,
    ],
    frameworks: [
      { name: 'spring', patterns: [/springframework/i, /spring boot/i] },
    ],
  },
  {
    language: 'kotlin',
    patterns: [
      /at .*\(.*\.kt:\d+\)/,
      /kotlin\./i,
      /KotlinNullPointerException/,
      /UninitializedPropertyAccessException/,
      /\.kt:\d+/,
    ],
    frameworks: [
      { name: 'ktor', patterns: [/ktor/i] },
    ],
  },
  {
    language: 'dart',
    patterns: [
      /NoSuchMethodError/,
      /RangeError/,
      /#\d+\s+.+\(.+\.dart:\d+:\d+\)/,
      /\.dart:\d+:\d+/,
      /flutter/i,
    ],
    frameworks: [
      { name: 'flutter', patterns: [/flutter/i, /widgets/i, /rendering/i] },
    ],
  },
  {
    language: 'swift',
    patterns: [
      /fatal error:/i,
      /unexpectedly found nil/i,
      /\.swift:\d+:\d+/,
    ],
    frameworks: [
      { name: 'swiftui', patterns: [/SwiftUI/i] },
    ],
  },
  {
    language: 'c',
    patterns: [
      /error:.*\.c:\d+/,
      /warning:.*\.c:\d+/,
      /implicit declaration of function/,
      /undefined reference to/,
      /segmentation fault/i,
      /SIGSEGV/i,
      /gcc .*\.c(?!pp|xx)/i,
      /clang .*\.c(?!pp|xx)/i,
    ],
    frameworks: [],
  },
  {
    language: 'c_cpp',
    patterns: [
      /error:.*\.cpp:\d+/,
      /error:.*\.cc:\d+/,
      /error:.*\.cxx:\d+/,
      /undefined reference to/,
      /segmentation fault/i,
      /core dumped/i,
      /g\+\+/i,
      /clang\+\+/i,
      /-std=c\+\+/i,
    ],
    frameworks: [],
  },
];

/**
 * Detect the language and framework from an error message.
 * @param {string} errorText - The raw error text
 * @returns {{ language: string, framework: string|null, confidence: number }}
 */
export function detectLanguage(errorText) {
  let bestMatch = { language: 'unknown', framework: null, confidence: 0 };

  const matchCounts = new Map();

  for (const langDef of LANGUAGE_PATTERNS) {
    let matchCount = 0;

    for (const pattern of langDef.patterns) {
      if (pattern.test(errorText)) {
        matchCount++;
      }
    }

    if (matchCount === 0) continue;

    const confidence = matchCount / langDef.patterns.length;
    matchCounts.set(langDef.language, matchCount);

    if (confidence > bestMatch.confidence) {
      bestMatch = { language: langDef.language, framework: null, confidence };

      // Check for framework matches
      for (const fw of langDef.frameworks) {
        for (const fwPattern of fw.patterns) {
          if (fwPattern.test(errorText)) {
            bestMatch.framework = fw.name;
            break;
          }
        }
        if (bestMatch.framework) break;
      }
    }
  }

  // If both C and C++ patterns match, bias based on explicit file/compiler hints.
  if (matchCounts.has('c') && matchCounts.has('c_cpp')) {
    const hasCppHint = /\.cpp:\d+|\.cc:\d+|\.cxx:\d+|g\+\+|clang\+\+|-std=c\+\+/i.test(errorText);
    if (hasCppHint) {
      bestMatch.language = 'c_cpp';
      bestMatch.confidence = Math.max(bestMatch.confidence, 0.6);
    } else {
      bestMatch.language = 'c';
      bestMatch.confidence = Math.max(bestMatch.confidence, 0.6);
    }
  }

  return bestMatch;
}
