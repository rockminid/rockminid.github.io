import { expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { SingleAnalyzer } from './SingleAnalyzer';

vi.mock('../context/ThemeContext', () => ({ useTheme: () => ({ theme: 'dark', isDark: true }) }));

const type = () => (screen.getByLabelText('Sample Type') as HTMLSelectElement).value;
const context = () => (screen.queryByLabelText('Texture / Field Context') as HTMLSelectElement | null)?.value;

it('opens a sample as what it was stated to be, and forgets that for the next sample', () => {
  const { unmount } = render(<SingleAnalyzer initialDeclared="mineral" />);
  expect(type()).toBe('mineral');
  fireEvent.click(screen.getByTitle(/^Load N-MORB Basalt/));
  expect(type()).toBe('unknown');
  unmount();

  render(<SingleAnalyzer initialDeclared="volcanic" />);
  expect([type(), context()]).toEqual(['whole_rock', 'volcanic']);
  fireEvent.click(screen.getByTitle(/^Load Mantle Dunite/));
  expect([type(), context()]).toEqual(['unknown', '']);
});
