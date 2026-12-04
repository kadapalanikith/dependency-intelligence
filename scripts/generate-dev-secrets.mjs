// Prints freshly generated development secrets in .env format.
import { generateKeyPairSync, randomBytes } from 'node:crypto';

const { privateKey, publicKey } = generateKeyPairSync('ed25519');
// Emit each PEM on a single line with literal "\n" escapes, so the output is valid both as a
// .env file and as a $GITHUB_ENV file (which rejects multi-line values). The config loader
// converts the escapes back into newlines.
const esc = (pem) => pem.trim().replace(/\n/g, '\\n');
console.log(`ENCRYPTION_KEY=${randomBytes(32).toString('base64')}`);
console.log(`JWT_PRIVATE_KEY="${esc(privateKey.export({ type: 'pkcs8', format: 'pem' }))}"`);
console.log(`JWT_PUBLIC_KEY="${esc(publicKey.export({ type: 'spki', format: 'pem' }))}"`);
