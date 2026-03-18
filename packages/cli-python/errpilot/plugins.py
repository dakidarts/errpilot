from __future__ import annotations

import re

PLUGIN_ANALYZERS = {}


def _register(name):
    def wrap(fn):
        PLUGIN_ANALYZERS[name] = fn
        return fn
    return wrap


@_register("python")
def analyze_python(text: str) -> str | None:
    context = []
    if "Traceback" in text:
        context.append("Python traceback detected.")
    if "TypeError" in text:
        context.append("TypeError: often caused by mismatched types or calling non-callables.")
    if "ModuleNotFoundError" in text:
        context.append("ModuleNotFoundError: verify package name and virtual environment.")
    return "\n".join(context) if context else None


@_register("javascript")
def analyze_js(text: str) -> str | None:
    context = []
    if "TypeError" in text:
        context.append("TypeError: check undefined variables and function calls.")
    if "ReferenceError" in text:
        context.append("ReferenceError: variable is not defined in scope.")
    if "ERR_" in text:
        context.append("Node.js error code detected; check Node docs for the code.")
    return "\n".join(context) if context else None


@_register("rust")
def analyze_rust(text: str) -> str | None:
    context = []
    m = re.search(r"E(\d{4})", text)
    if m:
        context.append(f"Rust error code: E{m.group(1)}")
        context.append(f"Lookup: https://doc.rust-lang.org/error_codes/E{m.group(1)}.html")
    return "\n".join(context) if context else None


@_register("go")
def analyze_go(text: str) -> str | None:
    context = []
    if "panic:" in text:
        context.append("Go panic detected: inspect stack trace and nil dereferences.")
    return "\n".join(context) if context else None


@_register("java")
def analyze_java(text: str) -> str | None:
    context = []
    if "Exception" in text:
        context.append("Java exception detected: check stack trace and null references.")
    return "\n".join(context) if context else None


@_register("csharp")
def analyze_csharp(text: str) -> str | None:
    context = []
    if "System." in text:
        context.append(".NET exception detected: check stack trace and null values.")
    return "\n".join(context) if context else None


@_register("cpp")
@_register("c")
def analyze_c(text: str) -> str | None:
    context = []
    if "undefined reference" in text.lower():
        context.append("Linker error: check libraries and function definitions.")
    return "\n".join(context) if context else None


@_register("ruby")
def analyze_ruby(text: str) -> str | None:
    context = []
    if "NoMethodError" in text:
        context.append("NoMethodError: check nil objects and method names.")
    return "\n".join(context) if context else None


@_register("php")
def analyze_php(text: str) -> str | None:
    context = []
    if "Undefined" in text:
        context.append("Undefined variable or index: check array keys and scope.")
    return "\n".join(context) if context else None


@_register("dart")
def analyze_dart(text: str) -> str | None:
    context = []
    if "Flutter" in text or "flutter" in text:
        context.append("Flutter error: check widget build methods and state updates.")
    return "\n".join(context) if context else None


@_register("kotlin")
def analyze_kotlin(text: str) -> str | None:
    context = []
    if "Exception" in text:
        context.append("Kotlin exception detected: check stack trace.")
    return "\n".join(context) if context else None


@_register("swift")
def analyze_swift(text: str) -> str | None:
    context = []
    if "fatal error" in text.lower():
        context.append("Swift fatal error: check force unwraps and optionals.")
    return "\n".join(context) if context else None


def run_plugin(language: str, text: str) -> str | None:
    fn = PLUGIN_ANALYZERS.get(language)
    if not fn:
        return None
    return fn(text)
