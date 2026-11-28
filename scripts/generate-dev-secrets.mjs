// Prints freshly generated development secrets in .env format.
import { generateKeyPairSync, randomBytes } from 'node:crypto';

const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const esc = (pem) => pem.trim().replace(/\n/g, '\n');
console.log(`ENCRYPTION_KEY=${randomBytes(32).toString('base64')}`);
console.log(`JWT_PRIVATE_KEY="${esc(privateKey.export({ type: 'pkcs8', format: 'pem' }))}"`);
console.log(`JWT_PUBLIC_KEY="${esc(publicKey.export({ type: 'spki', format: 'pem' }))}"`);
