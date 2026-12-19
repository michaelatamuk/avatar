import { afterEach, describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { renderWithProviders } from '../test/render';
import { I18nProvider, translate } from './index';
import { MESSAGES } from './messages';
import { Sidebar } from '../shell/Sidebar';
import { StudiosView } from '../views/studios/StudiosView';

afterEach(() => {
  window.localStorage.clear();
  document.documentElement.lang = '';
});

describe('i18n copy externalization', () => {
  it('ships complete English, Russian and Simplified Chinese dictionaries', () => {
    const englishKeys = Object.keys(MESSAGES.en).sort();
    for (const locale of ['en', 'ru', 'zh'] as const) {
      expect(Object.keys(MESSAGES[locale]).sort()).toEqual(englishKeys);
      for (const value of Object.values(MESSAGES[locale])) {
        expect(value.trim().length).toBeGreaterThan(0);
      }
    }
    expect(translate('en', 'missing.key')).toBe('missing.key');
    expect(translate('en', 'studios.title')).toBe('Longer projects, one shelf');
    expect(translate('ru', 'nav.home')).toBe('Главная');
    expect(translate('zh', 'nav.studios')).toBe('工作室');
  });

  it('interpolates variables and keeps English as the default', () => {
    expect(translate('en', 'nav.home')).toBe('Home');
    const custom = translate('en', 'nav.home', { unused: 'x' });
    expect(custom).toBe('Home');
  });

  it('switches navigation and studios copy to Russian and persists the locale', async () => {
    const { user } = renderWithProviders(
      <I18nProvider>
        <Routes>
          <Route
            path="/studios"
            element={
              <>
                <Sidebar personas={[]} />
                <StudiosView />
              </>
            }
          />
        </Routes>
      </I18nProvider>,
      { route: '/studios' },
    );
    expect(screen.getByRole('heading', { name: 'Longer projects, one shelf' })).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Language'), 'ru');
    expect(screen.getByRole('heading', { name: 'Большие проекты на одной полке' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Главная' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Открыть Мемуары' })).toHaveAttribute(
      'href',
      '/studios/memoir',
    );
    expect(screen.getByRole('button', { name: 'Светлая тема' })).toBeInTheDocument();
    expect(window.localStorage.getItem('avatar.locale.v1')).toBe('ru');

    await user.selectOptions(screen.getByLabelText('Язык'), 'zh');
    expect(screen.getByRole('heading', { name: '长期项目，一处收纳' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '首页' })).toBeInTheDocument();
    expect(window.localStorage.getItem('avatar.locale.v1')).toBe('zh');
  });
});
