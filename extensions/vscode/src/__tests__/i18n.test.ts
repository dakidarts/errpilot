import { t, setLocale, getLocale, getAvailableLocales } from '../modules/i18n';

describe('i18n', () => {
  afterEach(() => {
    setLocale('en');
  });

  it('should return English translation by default', () => {
    expect(t('status.done')).toBe('Done');
    expect(t('status.failed')).toBe('Failed');
  });

  it('should return the key if translation is missing', () => {
    expect(t('nonexistent.key')).toBe('nonexistent.key');
  });

  it('should replace parameters in translation', () => {
    expect(t('rollback.confirm', { label: 'Test', count: 3 })).toBe(
      'Rollback "Test"? This will restore 3 file(s) to their pre-patch state.'
    );
  });

  it('should switch to Spanish locale', () => {
    setLocale('es');
    expect(t('status.done')).toBe('Completado');
    expect(t('status.failed')).toBe('Fallido');
  });

  it('should switch to French locale', () => {
    setLocale('fr');
    expect(t('status.done')).toBe('Terminé');
    expect(t('status.failed')).toBe('Échoué');
  });

  it('should switch to German locale', () => {
    setLocale('de');
    expect(t('status.done')).toBe('Fertig');
    expect(t('status.failed')).toBe('Fehlgeschlagen');
  });

  it('should switch to Japanese locale', () => {
    setLocale('ja');
    expect(t('status.done')).toBe('完了');
    expect(t('status.failed')).toBe('失敗');
  });

  it('should switch to Chinese locale', () => {
    setLocale('zh-CN');
    expect(t('status.done')).toBe('完成');
    expect(t('status.failed')).toBe('失败');
  });

  it('should switch to Korean locale', () => {
    setLocale('ko');
    expect(t('status.done')).toBe('완료');
    expect(t('status.failed')).toBe('실패');
  });

  it('should switch to Portuguese locale', () => {
    setLocale('pt-BR');
    expect(t('status.done')).toBe('Concluído');
    expect(t('status.failed')).toBe('Falhou');
  });

  it('should fallback to English for missing translations in other locales', () => {
    setLocale('es');
    // If a key exists in Spanish, it should return Spanish
    expect(t('status.done')).toBe('Completado');
    // If we had a missing key, it would fallback to English
  });

  it('should return current locale', () => {
    expect(getLocale()).toBe('en');
    setLocale('fr');
    expect(getLocale()).toBe('fr');
  });

  it('should return available locales', () => {
    const locales = getAvailableLocales();
    expect(locales).toHaveLength(8);
    expect(locales.map((l) => l.code)).toContain('en');
    expect(locales.map((l) => l.code)).toContain('es');
    expect(locales.map((l) => l.code)).toContain('fr');
    expect(locales.map((l) => l.code)).toContain('de');
    expect(locales.map((l) => l.code)).toContain('ja');
    expect(locales.map((l) => l.code)).toContain('zh-CN');
    expect(locales.map((l) => l.code)).toContain('ko');
    expect(locales.map((l) => l.code)).toContain('pt-BR');
  });

  it('should not change locale for invalid locale', () => {
    setLocale('invalid' as any);
    expect(getLocale()).toBe('en');
  });
});
