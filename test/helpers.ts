import { buildManifest } from '../src/manifest';
export const manifestCheck = () => buildManifest() as ReturnType<typeof buildManifest> & { content_scripts?: unknown };
