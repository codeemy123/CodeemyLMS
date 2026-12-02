export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const TRUSTED_PRODUCTION_ORIGINS = [
  'https://lerno.codeemy.in',
  'https://api.lerno.codeemy.in',
  'https://learnoin.netlify.app',
];

function configuredOrigins(environment) {
  const fromEnv = String(environment.LMS_PUBLIC_ORIGINS || '')
    .split(',')
    .map((value) => value.trim().replace(/\/$/, ''))
    .filter((value) => {
      try {
        return new URL(value).origin === value;
      } catch {
        return false;
      }
    });
  return [...new Set([...TRUSTED_PRODUCTION_ORIGINS, ...fromEnv])];
}

export function assertOrigin(request, environment = process.env) {
  const origin = request.headers.get('origin');
  try {
    if (!origin) throw new Error();
    const source = new URL(origin);
    const host = request.headers.get('host') || new URL(request.url).host;
    const allowed = configuredOrigins(environment);

    if (environment.NODE_ENV === 'production') {
      if (!allowed.includes(source.origin)) throw new Error();
    } else {
      if (source.host !== host && !allowed.includes(source.origin)) throw new Error();
    }
  } catch {
    throw new ApiError(403, 'A same-origin request is required.');
  }
}
export async function jsonBody(request) {
  if (!request.headers.get('content-type')?.includes('application/json'))
    throw new ApiError(415, 'Send JSON.');
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError(400, 'Missing request body.');
  const chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 1048576) {
      await reader.cancel();
      throw new ApiError(413, 'Request exceeds 1 MB.');
    }
    chunks.push(value);
  }
  try {
    const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!data || Array.isArray(data) || typeof data !== 'object') throw new Error();
    return data;
  } catch {
    throw new ApiError(400, 'Invalid JSON object.');
  }
}
export function uuid(value) {
  if (
    typeof value !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  )
    throw new ApiError(400, 'Invalid record ID.');
  return value;
}
export function text(value, max = 255, required = true) {
  if (typeof value !== 'string' || value.trim().length > max || (required && !value.trim()))
    throw new ApiError(400, 'Invalid text field.');
  return value.trim();
}
export function choice(value, values) {
  if (!values.includes(value)) throw new ApiError(400, 'Invalid selection.');
  return value;
}
export function roleAllowed(actor, roles) {
  if (!roles.includes(actor.role))
    throw new ApiError(403, 'This action is not allowed for your role.');
}
export function numeric(value, min = 0, max = 100) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max)
    throw new ApiError(400, 'Invalid numeric value.');
  return value;
}
export function errorResponse(error) {
  let status = error.status || 500,
    message = error.status ? error.message : 'The request could not be completed.';
  if (error.code === 'P2002') {
    status = 409;
    message = 'A matching record already exists.';
  }
  if (error.code === 'P2025') {
    status = 404;
    message = 'Record not found.';
  }
  if (error.code === 'P2021' || error.code === 'P2022') {
    status = 503;
    message =
      'A required database table or column is missing. Run the latest database migration and try again.';
  }
  if (error.code === 'P1010') {
    status = 503;
    message =
      'The database user is missing a required permission. Contact the administrator to apply the latest migration grants.';
  }
  if (error.message === 'DATABASE_NOT_CONFIGURED') {
    status = 503;
    message = 'Database configuration is required.';
  }
  if (!error.status)
    console.error('API request failed:', {
      code: error.code || null,
      name: error.name,
      target: error.meta?.modelName || error.meta?.column || null,
      ...(error.code === 'P2022'
        ? { column: error.meta?.column ?? error.meta?.driverAdapterError?.cause?.column ?? null }
        : {}),
    });
  return Response.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
}
