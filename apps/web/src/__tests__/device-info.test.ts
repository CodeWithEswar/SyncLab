import { describe, expect, it } from 'vitest';
import { parseDeviceInfo } from '../features/account/device-info';

describe('parseDeviceInfo', () => {
  it('detects Android mobile with model from UA Client Hints', () => {
    const info = parseDeviceInfo({
      userAgent:
        'Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36',
      maxTouchPoints: 5,
      highEntropy: {
        mobile: true,
        platform: 'Android',
        platformVersion: '14.0.0',
        model: 'Pixel 8',
        brands: [{ brand: 'Google Chrome', version: '126' }],
      },
    });
    expect(info.category).toBe('mobile');
    expect(info.categoryLabel).toBe('Mobile');
    expect(info.model).toBe('Pixel 8');
    expect(info.os).toBe('Android 14');
    expect(info.browser).toBe('Chrome 126');
  });

  it('detects Android mobile model fallback from UA string when Client Hints are absent', () => {
    const info = parseDeviceInfo({
      userAgent:
        'Mozilla/5.0 (Linux; Android 13; SM-S918B Build/TP1A.220624.014) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36',
    });
    expect(info.category).toBe('mobile');
    expect(info.model).toBe('SM-S918B');
    expect(info.os).toBe('Android 13');
  });

  it('detects tablet devices including iPadOS desktop-style UA and Android tablets', () => {
    const ipad = parseDeviceInfo({
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.5 Safari/605.1.15',
      maxTouchPoints: 5,
    });
    expect(ipad.category).toBe('tablet');

    const androidTab = parseDeviceInfo({
      userAgent:
        'Mozilla/5.0 (Linux; Android 13; SM-X900 Build/TP1A) AppleWebKit/537.36 Chrome/120.0 Safari/537.36',
      maxTouchPoints: 5,
    });
    expect(androidTab.category).toBe('tablet');
    expect(androidTab.model).toBe('SM-X900');
  });

  it('detects Windows 11 desktop honestly with null model when browser withholds it', () => {
    const info = parseDeviceInfo({
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
      highEntropy: {
        mobile: false,
        platform: 'Windows',
        platformVersion: '15.0.0',
        model: '',
        brands: [{ brand: 'Google Chrome', version: '126' }],
      },
    });
    expect(info.category).toBe('desktop');
    expect(info.model).toBeNull();
    expect(info.os).toBe('Windows 11');
    expect(info.browser).toBe('Chrome 126');
  });
});
