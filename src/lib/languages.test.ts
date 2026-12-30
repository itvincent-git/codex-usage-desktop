import { describe, expect, it } from "vitest";
import { format } from "date-fns";
import { findLanguage, getLanguage, languages } from "./languages";
import { getReleaseNotes } from "./release-notes";

function translationEntries(translations: object, prefix = ""): [string, string][] {
  return Object.entries(translations).flatMap(([key, value]) => {
    const path = `${prefix}${key}`;
    return typeof value === "string" ? [[path, value]] : translationEntries(value, `${path}.`);
  });
}

describe("language configuration", () => {
  it("matches supported system locales without treating Traditional Chinese as Simplified Chinese", () => {
    expect(findLanguage("en-GB")).toBe("en");
    expect(findLanguage("zh-Hans-SG")).toBe("zh");
    expect(findLanguage("ja-JP")).toBe("ja");
    expect(languages.ja.dateLocale.code).toBe("ja");
  });

  it.each([
    "zh-Hant", "zh-Hant-TW", "zh-Hant-HK", "zh-Hant-MO", "ZH-hANT",
    "zh-TW", "zh-TW-u-nu-latn", "zh-HK", "zh-HK-x-private", "zh-MO", "zh-MO-u-ca-chinese",
  ])("recognizes %s as Traditional Chinese", (locale) => {
    expect(findLanguage(locale)).toBe("zh-Hant");
    expect(getLanguage(locale)).toBe("zh-Hant");
  });

  it.each(["zh", "zh-CN", "zh-SG", "zh-Hans", "zh-Hans-CN", "zh-CN-u-nu-latn"])(
    "keeps %s as Simplified Chinese", (locale) => {
      expect(findLanguage(locale)).toBe("zh");
    },
  );

  it.each(["ko", "ko-KR", "KO-kr", "ko-KP", "ko-KR-u-nu-latn"])("recognizes %s as Korean", (locale) => {
    expect(findLanguage(locale)).toBe("ko");
    expect(getLanguage(locale)).toBe("ko");
  });

  it.each(["de", "de-DE", "de-AT", "de-CH", "DE-de", "de-DE-u-nu-latn"])("recognizes %s as German", (locale) => {
    expect(findLanguage(locale)).toBe("de");
    expect(getLanguage(locale)).toBe("de");
  });

  it("uses German date and number locales", () => {
    expect(languages.de.name).toBe("Deutsch");
    expect(languages.de.dateLocale.code).toBe("de");
    expect(languages.de.intlLocale).toBe("de-DE");
    expect(format(new Date(2026, 9, 7), "PPPP", { locale: languages.de.dateLocale })).toBe("Mittwoch, 7. Oktober 2026");
  });

  it.each([
    ["fr", "fr-FR", "fr-CA", "mercredi 7 octobre 2026"],
    ["es", "es-ES", "es-MX", "miércoles, 7 de octubre de 2026"],
  ] as const)("recognizes regional variants and formats dates in %s", (code, locale, variant, date) => {
    expect(findLanguage(locale)).toBe(code);
    expect(findLanguage(variant)).toBe(code);
    expect(languages[code].intlLocale).toBe(locale);
    expect(format(new Date(2026, 9, 7), "PPPP", { locale: languages[code].dateLocale })).toBe(date);
  });

  it.each(["de", "fr", "es"] as const)("includes every English key in %s and preserves parameters and markup", (code) => {
    const english = Object.fromEntries(translationEntries(languages.en.translations));
    const translated = Object.fromEntries(translationEntries(languages[code].translations));
    expect(Object.keys(translated).sort()).toEqual(Object.keys(english).sort());
    for (const [key, value] of Object.entries(translated)) {
      expect(value.trim(), key).not.toBe("");
      const parameters = (text: string) => (text.match(/\{\{[^}]+\}\}|\{(?:remaining|reset)\}|<\/?[a-z]+>/g) ?? []).sort();
      // French uses the singular form for both 0 and 1 sessions.
      const source = code === "fr" && key === "sessions.count_sessions_one" ? english["sessions.count_sessions_other"] : english[key];
      expect(parameters(value), key).toEqual(parameters(source));
    }
  });

  it("selects German release notes and falls back to English when missing", () => {
    const notes = JSON.stringify({ en: "English notes", de: "Deutsche Versionshinweise" });
    expect(getReleaseNotes(notes, "de-DE")).toBe("Deutsche Versionshinweise");
    expect(getReleaseNotes('{"en":"English notes"}', "de-AT")).toBe("English notes");
  });

  it.each(["it-IT", "unknown", "zh-Hantfoo", "zh-TWfoo"])("falls back to English for %s", (locale) => {
    expect(findLanguage(locale)).toBeUndefined();
    expect(getLanguage(locale)).toBe("en");
  });

  it("uses Taiwanese date and number locales", () => {
    const language = languages["zh-Hant"];
    expect(language.dateLocale.code).toBe("zh-TW");
    expect(language.intlLocale).toBe("zh-TW");
    expect(format(new Date(2026, 9, 7), "PPPP", { locale: language.dateLocale })).toBe("2026年10月7日 星期三");
  });

  it("includes all Chinese translation keys and preserves interpolation parameters", () => {
    const simplified = Object.fromEntries(translationEntries(languages.zh.translations));
    const traditional = Object.fromEntries(translationEntries(languages["zh-Hant"].translations));
    expect(Object.keys(traditional).sort()).toEqual(Object.keys(simplified).sort());
    for (const [key, value] of Object.entries(traditional)) {
      expect(value.trim(), key).not.toBe("");
      const parameters = (text: string) => (text.match(/\{\{[^}]+\}\}|\{(?:remaining|reset)\}/g) ?? []).sort();
      expect(parameters(value), key).toEqual(parameters(simplified[key]));
    }
  });

  it("uses Korean date and number locales", () => {
    expect(languages.ko.name).toBe("한국어");
    expect(languages.ko.dateLocale.code).toBe("ko");
    expect(languages.ko.intlLocale).toBe("ko-KR");
    expect(format(new Date(2026, 9, 7), "PPPP", { locale: languages.ko.dateLocale })).toBe("2026년 10월 7일 수요일");
  });

  it("includes every English key in Korean and preserves interpolation parameters", () => {
    const english = Object.fromEntries(translationEntries(languages.en.translations));
    const korean = Object.fromEntries(translationEntries(languages.ko.translations));
    expect(Object.keys(korean).sort()).toEqual(Object.keys(english).sort());
    for (const [key, value] of Object.entries(korean)) {
      expect(value.trim(), key).not.toBe("");
      const parameters = (text: string) => (text.match(/\{\{[^}]+\}\}|\{(?:remaining|reset)\}/g) ?? []).sort();
      expect(parameters(value), key).toEqual(parameters(english[key]));
    }
  });

  it.each(Object.entries(languages))("includes all trend translations in %s and preserves interpolation parameters", (_code, language) => {
    const english = Object.fromEntries(translationEntries(languages.en.translations.trends));
    const translated = Object.fromEntries(translationEntries(language.translations.trends));
    expect(Object.keys(translated).sort()).toEqual(Object.keys(english).sort());
    for (const [key, value] of Object.entries(translated)) {
      expect(value.trim(), key).not.toBe("");
      const parameters = (text: string) => (text.match(/\{\{[^}]+\}\}/g) ?? []).sort();
      expect(parameters(value), key).toEqual(parameters(english[key]));
    }
  });

  it("selects Korean release notes and falls back to English when missing", () => {
    const notes = JSON.stringify({ en: "English notes", ko: "한국어 업데이트 내역" });
    expect(getReleaseNotes(notes, "ko")).toBe("한국어 업데이트 내역");
    expect(getReleaseNotes(notes, "ko-KR")).toBe("한국어 업데이트 내역");
    expect(getReleaseNotes('{"en":"English notes","ko":null}', "ko")).toBe("English notes");
    expect(getReleaseNotes('{"en":"English notes"}', "ko-KR")).toBe("English notes");
  });

  it("selects localized release notes and falls back to English", () => {
    const notes = JSON.stringify({ en: "English notes", zh: "中文说明", ja: "日本語の説明" });
    expect(getReleaseNotes(notes, "ja-JP")).toBe("日本語の説明");
    expect(getReleaseNotes(notes, "fr-FR")).toBe("English notes");
    expect(getReleaseNotes('{"en":"English notes","ja":null}', "ja")).toBe("English notes");
    expect(getReleaseNotes("Plain notes", "ja")).toBe("Plain notes");
  });

  it("selects Traditional Chinese release notes and falls back to English when missing", () => {
    const notes = JSON.stringify({ en: "English notes", zh: "简体说明", "zh-Hant": "繁體更新說明" });
    for (const locale of ["zh-Hant", "zh-TW", "zh-HK", "zh-MO"]) {
      expect(getReleaseNotes(notes, locale)).toBe("繁體更新說明");
      expect(getReleaseNotes('{"en":"English notes","zh":"简体说明"}', locale)).toBe("English notes");
    }
    expect(getReleaseNotes(notes, "zh")).toBe("简体说明");
    expect(getReleaseNotes('{"en":"English notes","zh-Hant":null}', "zh-Hant")).toBe("English notes");
  });
});
