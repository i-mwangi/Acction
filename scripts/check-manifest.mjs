import { validate } from '@forge/manifest';
const result = await validate();
if (!result.success) {
  for (const error of result.errors) console.error(`${error.line}:${error.column} ${error.message}`);
  process.exitCode = 1;
} else console.log('Forge manifest schema validation passed. App registration and installed-site validation still required.');
