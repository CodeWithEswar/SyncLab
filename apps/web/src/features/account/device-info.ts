import { useEffect, useState } from 'react';

export type DeviceCategory = 'mobile' | 'tablet' | 'desktop';

export interface CurrentDeviceInfo {
  readonly category: DeviceCategory;
  readonly categoryLabel: 'Mobile' | 'Tablet' | 'Desktop';
  /** Exact hardware model when exposed by the browser; null when withheld for privacy. */
  readonly model: string | null;
  readonly os: string;
  readonly browser: string;
  readonly source: 'ua-ch' | 'ua-string' | 'unavailable';
}

interface NavigatorUADataLike {
  readonly mobile?: boolean;
  readonly platform?: string;
  readonly brands?: readonly { readonly brand: string; readonly version: string }[];
  getHighEntropyValues?: (hints: readonly string[]) => Promise<{
    readonly model?: string;
    readonly platform?: string;
    readonly platformVersion?: string;
    readonly formFactors?: readonly string[];
  }>;
}

const UNKNOWN_DEVICE: CurrentDeviceInfo = {
  category: 'desktop',
  categoryLabel: 'Desktop',
  model: null,
  os: 'Unknown',
  browser: 'Unknown',
  source: 'unavailable',
};

function categoryToLabel(category: DeviceCategory): CurrentDeviceInfo['categoryLabel'] {
  if (category === 'mobile') return 'Mobile';
  if (category === 'tablet') return 'Tablet';
  return 'Desktop';
}

function detectBrowser(
  ua: string,
  brands?: readonly { readonly brand: string; readonly version: string }[],
): string {
  if (brands && brands.length > 0) {
    const meaningful = brands.find(
      (entry) =>
        !/not[_\s/-]*a[_\s/-]*brand|chromium/i.test(entry.brand) && entry.brand.trim().length > 0,
    );
    if (meaningful) {
      return `${meaningful.brand.replace(/^Google\s+/i, '').replace(/^Microsoft\s+/i, '')} ${meaningful.version}`.trim();
    }
  }

  const rules: readonly [RegExp, string][] = [
    [/EdgA?\/(\d+(?:\.\d+)?)/, 'Edge'],
    [/OPR\/(\d+(?:\.\d+)?)/, 'Opera'],
    [/Firefox\/(\d+(?:\.\d+)?)/, 'Firefox'],
    [/Chrome\/(\d+(?:\.\d+)?)/, 'Chrome'],
    [/Version\/(\d+(?:\.\d+)?).*Safari\//, 'Safari'],
  ];

  for (const [pattern, name] of rules) {
    const match = pattern.exec(ua);
    if (match?.[1]) return `${name} ${match[1]}`;
  }
  return 'Unknown';
}

function detectOs(ua: string, platform?: string, platformVersion?: string): string {
  if (/iPad/i.test(ua)) {
    const v = /OS (\d+[._]\d+)/.exec(ua)?.[1]?.replaceAll('_', '.');
    return v ? `iPadOS ${v}` : 'iPadOS';
  }
  if (/iPhone|iPod/i.test(ua)) {
    const v = /OS (\d+[._]\d+)/.exec(ua)?.[1]?.replaceAll('_', '.');
    return v ? `iOS ${v}` : 'iOS';
  }
  if (/Android/i.test(ua) || platform === 'Android') {
    const v = platformVersion?.split('.')[0] || /Android (\d+(?:\.\d+)?)/i.exec(ua)?.[1];
    return v ? `Android ${v}` : 'Android';
  }
  if (/Windows/i.test(ua) || platform === 'Windows') {
    const major = Number(platformVersion?.split('.')[0] ?? 0);
    if (major >= 13) return 'Windows 11';
    if (/Windows NT 10\.0/i.test(ua) || major >= 1) return 'Windows 10/11';
    return 'Windows';
  }
  if (/CrOS/i.test(ua) || platform === 'Chrome OS') return 'ChromeOS';
  if (/Macintosh|Mac OS X/i.test(ua) || platform === 'macOS') {
    const v =
      platformVersion?.split('.')[0] || /Mac OS X (\d+[._]\d+)/.exec(ua)?.[1]?.replaceAll('_', '.');
    return v ? `macOS ${v}` : 'macOS';
  }
  if (/Linux/i.test(ua) || platform === 'Linux') return 'Linux';
  return platform?.trim() || 'Unknown';
}

function detectCategory({
  ua,
  maxTouchPoints,
  uaDataMobile,
  formFactors,
}: {
  readonly ua: string;
  readonly maxTouchPoints: number;
  readonly uaDataMobile?: boolean | undefined;
  readonly formFactors?: readonly string[] | undefined;
}): DeviceCategory {
  if (formFactors?.some((f) => /tablet|eink/i.test(f))) return 'tablet';
  if (/iPad|PlayBook|Silk|Kindle|Tab\b/i.test(ua)) return 'tablet';
  // iPadOS 13+ reports Macintosh in UA while exposing multi-touch capability.
  if (/Macintosh/i.test(ua) && maxTouchPoints > 1) return 'tablet';
  if (/Android/i.test(ua) && !/Mobile/i.test(ua)) return 'tablet';
  if (uaDataMobile === true) return 'mobile';
  if (/iPhone|iPod|Android.*Mobile|Windows Phone|Mobile/i.test(ua)) return 'mobile';
  return 'desktop';
}

function detectModelFromUa(ua: string): string | null {
  if (/iPad/i.test(ua)) return 'iPad';
  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/iPod/i.test(ua)) return 'iPod';
  // Android UA tokens commonly embed the hardware model right before "Build/"
  const androidBuildMatch = /;\s*([^;)]+?)\s+Build\//i.exec(ua);
  const candidate = androidBuildMatch?.[1]?.trim();
  if (candidate && candidate.length > 0 && candidate.length <= 60 && candidate !== 'wv') {
    return candidate;
  }
  return null;
}

/**
 * Pure parser usable in tests and non-browser environments.
 * Never fabricates hardware model names when withheld by the browser.
 */
export function parseDeviceInfo(input: {
  readonly userAgent: string;
  readonly maxTouchPoints?: number | undefined;
  readonly highEntropy?:
    | {
        readonly model?: string | undefined;
        readonly platform?: string | undefined;
        readonly platformVersion?: string | undefined;
        readonly mobile?: boolean | undefined;
        readonly brands?:
          readonly { readonly brand: string; readonly version: string }[] | undefined;
        readonly formFactors?: readonly string[] | undefined;
      }
    | undefined;
}): CurrentDeviceInfo {
  const ua = input.userAgent.trim();
  if (!ua && !input.highEntropy) return UNKNOWN_DEVICE;

  const he = input.highEntropy;
  const category = detectCategory({
    ua,
    maxTouchPoints: input.maxTouchPoints ?? 0,
    uaDataMobile: he?.mobile,
    formFactors: he?.formFactors,
  });

  const heModel = he?.model?.trim();
  const model = heModel && heModel.length > 0 ? heModel : detectModelFromUa(ua);

  return {
    category,
    categoryLabel: categoryToLabel(category),
    model,
    os: detectOs(ua, he?.platform, he?.platformVersion),
    browser: detectBrowser(ua, he?.brands),
    source: he ? 'ua-ch' : 'ua-string',
  };
}

/**
 * Detects the current browser's device category (mobile / tablet / desktop),
 * OS, browser, and hardware model when exposed via User-Agent Client Hints.
 * Runs strictly locally with zero network requests or persistent tracking.
 */
export function useCurrentDeviceInfo(): CurrentDeviceInfo {
  const [info, setInfo] = useState<CurrentDeviceInfo>(() => {
    if (typeof navigator === 'undefined') return UNKNOWN_DEVICE;
    const uaData = (navigator as Navigator & { userAgentData?: NavigatorUADataLike }).userAgentData;
    return parseDeviceInfo({
      userAgent: navigator.userAgent,
      maxTouchPoints: navigator.maxTouchPoints ?? 0,
      ...(uaData
        ? {
            highEntropy: {
              mobile: uaData.mobile,
              platform: uaData.platform,
              brands: uaData.brands,
            },
          }
        : {}),
    });
  });

  useEffect(() => {
    if (typeof navigator === 'undefined') return undefined;
    const uaData = (navigator as Navigator & { userAgentData?: NavigatorUADataLike }).userAgentData;
    if (!uaData?.getHighEntropyValues) return undefined;

    let cancelled = false;
    void uaData
      .getHighEntropyValues(['model', 'platform', 'platformVersion', 'formFactors'])
      .then((values) => {
        if (cancelled) return;
        setInfo(
          parseDeviceInfo({
            userAgent: navigator.userAgent,
            maxTouchPoints: navigator.maxTouchPoints ?? 0,
            highEntropy: {
              model: values.model,
              platform: values.platform ?? uaData.platform,
              platformVersion: values.platformVersion,
              mobile: uaData.mobile,
              brands: uaData.brands,
              formFactors: values.formFactors,
            },
          }),
        );
      })
      .catch(() => {
        // Keep synchronous UA fallback if Client Hints are blocked or unavailable.
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return info;
}
