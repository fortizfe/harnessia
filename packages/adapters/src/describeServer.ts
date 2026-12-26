import { asFields, asText } from './readJson';

/** What could be a password: a word that says so, or a long run of letters and digits. */
const SECRET =
  /key|token|secret|passw|auth|bearer|credential|(?=[\w-]*\d)(?=[\w-]*[a-z])[\w-]{20,}/i;
/** Only the name of a variable, maybe after a word such as `Bearer`. */
const REFERENCE = /^(\w+ )?\$\{\w+\}$/;

/**
 * The arguments that add an MCP server with APM, and the variables that are left for the
 * user to set. No value of a variable or a header is copied, as it may be a secret.
 */
export function describeServer(
  name: string,
  server: unknown,
): { args: string[]; variables: string[] } | { reason: string } {
  const fields = asFields(server);
  const url = asText(fields.url);
  const type = fields.type ?? (url ? undefined : 'stdio');
  if (!/^\w[\w.-]*$/.test(name)) return { reason: 'Its name cannot go in a command.' };

  const variables: string[] = [];
  const keep = (option: string, values: unknown) =>
    Object.entries(asFields(values)).flatMap(([key, value]) => {
      if (typeof value === 'string' && REFERENCE.test(value))
        return [option, `${key}=${value}`];
      const variable = key.replace(/\W/g, '_').toUpperCase();
      variables.push(variable);
      return [option, `${key}=\${${variable}}`];
    });
  const isName = (key: string) => /^[A-Za-z_][\w-]*$/.test(key);
  const names = [fields.env, fields.headers].flatMap((one) => Object.keys(asFields(one)));
  if (!names.every(isName)) return { reason: 'One of its variables has a strange name.' };

  if (type === 'stdio') {
    const command = asText(fields.command);
    const args: unknown[] = [fields.args ?? []].flat();
    if (!command || !args.every((one) => typeof one === 'string'))
      return { reason: 'Its command is not valid.' };
    if ([command, ...args].some((one) => SECRET.test(one)))
      return { reason: 'Its command may have a secret. Add it by hand.' };
    const env = keep('--env', fields.env);
    return { args: ['--mcp', name, ...env, '--', command, ...args], variables };
  }
  if (type !== 'http' && type !== 'streamable-http' && type !== 'sse')
    return { reason: 'APM cannot add this type of server.' };
  if (!url || !/^https?:$/.test(URL.parse(url)?.protocol ?? ''))
    return { reason: 'Its address is not valid.' };
  if (SECRET.test(url) || /[?@]/.test(url))
    return { reason: 'Its address may have a secret. Add it by hand.' };
  const transport = type === 'sse' ? 'sse' : 'http';
  const headers = keep('--header', fields.headers);
  return {
    args: ['--mcp', name, '--transport', transport, '--url', url, ...headers],
    variables,
  };
}
