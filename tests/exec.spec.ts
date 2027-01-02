import { exec } from '../src/utils';

test('a warning does not fail the command', async () => {
  const warnings: string[] = [];
  expect(await exec('echo out && echo careful >&2', {}, w => warnings.push(w.trim()))).toContain('out');
  expect(warnings).toEqual(['careful']);
});

test('an error code fails the command', async () => {
  await expect(exec('echo broken >&2 && exit 1')).rejects.toThrow('broken');
});
