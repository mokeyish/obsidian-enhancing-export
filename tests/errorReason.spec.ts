import { errorReason, exec } from '../src/utils';

const command = 'printf "\\nfirst reason\\n\\nsecond reason\\n" >&2;\nexit 1';

(process.platform === 'win32' ? test.skip : test).each([
  ['of several lines, with an empty line before the reason', command, 'first reason\n\nsecond reason'],
  ['without a reason', 'exit 1', 'Error: Command failed: exit 1'],
])('shows only the reason of a failed command %s', async (_, cmd, expected) => {
  const error = await exec(cmd).catch(e => e);
  expect(errorReason(error, cmd)).toBe(expected);
});

test('shows another error as it is', () => {
  expect(errorReason(new TypeError('no folder'), 'pandoc')).toBe('TypeError: no folder');
});
