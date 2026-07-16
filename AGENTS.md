# Engineering guidance

- Prefer the smallest complete implementation. Do not add frameworks, services, or abstractions for hypothetical scale.
- Keep modules focused and usually below 200 lines. Refactor or delete before extending an oversized module.
- Use platform capabilities and existing dependencies before adding packages.
- Keep model providers behind one narrow interface; editorial policy belongs in versioned prompts and deterministic gates.
- Every abstraction needs a current second use or a clear testing boundary.
- Preserve source provenance and fail closed when model output is invalid.
- Run `npm run typecheck`, `npm test`, and `npm run build` before publishing a checkpoint.
