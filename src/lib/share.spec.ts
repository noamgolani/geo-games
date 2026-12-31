import { readFileSync } from 'node:fs';
import { expect, test, vi } from 'vitest';
import type { Progress } from './engine';
import sample from './sample-streets.json';
import { unpack } from './streets';
import { en, he } from './later-strings';

const file = unpack(sample);
const [first] = file.streets.map((street) => street.code);
const run = { named: [first ?? 0], beaches: [], hard: false };
const score = {
	km: 27.8,
	percent: 3.7,
	named: 12,
	shore: 27,
	neighbourhoods: [16].slice(1),
	english: true
};
const plate = {
	title: en.title,
	...en.share_picture(27.8, 3.7, 12),
	address: 'geo-games.test'
};
const declared = new Map(
	[
		...readFileSync(new URL('tokens.css', import.meta.url), 'utf8').matchAll(
			/(--[\w-]+):\s*([^;]+);/gu
		)
	].map(([, name, value]) => [name, value])
);

const decoded = (uri: string) => decodeURIComponent(uri.slice(uri.indexOf(',') + 1));

class Reader extends EventTarget {
	result = '';
	async readAsDataURL(blob: Blob) {
		this.result = `data:font/woff2;base64,${Buffer.from(await blob.arrayBuffer()).toString('base64')}`;
		this.dispatchEvent(new Event('load'));
	}
}

const onNewPage = async () => {
	vi.resetModules();
	return (await import('./share')).picture;
};

type Answer = () => Response | Promise<Response>;

const never = () => new Promise<Response>(() => {});

const shared = async (
	places: Answer = () => new Response(readFileSync('static/places.json')),
	canDraw = true,
	progress: Progress = run,
	shown = score,
	areas: Answer = () => new Response('{}')
) => {
	vi.stubGlobal('fetch', (url: string) =>
		Promise.resolve(url).then((path) => {
			if (path.includes('places.json')) return places();
			return path.includes('areas.json') ? areas() : new Response(`font ${path}`);
		})
	);
	vi.stubGlobal('dispatchEvent', vi.fn());
	vi.stubGlobal('FileReader', Reader);
	vi.stubGlobal('location', { host: 'geo-games.test', origin: 'https://geo-games.test' });
	const image = {
		src: '',
		naturalWidth: 0,
		naturalHeight: 0,
		decode: () => {
			const [, width, height] =
				/<svg[^>]* width="(\d+)" height="(\d+)"/u.exec(decoded(image.src)) ?? [];
			image.naturalWidth = Number(width);
			image.naturalHeight = Number(height);
			return Promise.resolve();
		}
	};
	vi.stubGlobal('Image', function created() {
		return image;
	});
	vi.stubGlobal('OffscreenCanvas', function created(width: number, height: number) {
		let painted = '';
		return {
			getContext: () => ({
				drawImage: ({ src }: { src: string }) => {
					painted = `${width}x${height} ${src}`;
				}
			}),
			convertToBlob: () =>
				canDraw ? Promise.resolve(new Blob([painted])) : Promise.reject(new Error('no png'))
		};
	});
	vi.stubGlobal('document', { documentElement: {} });
	vi.stubGlobal('getComputedStyle', () => ({
		getPropertyValue: (name: string) => declared.get(name) ?? ''
	}));
	const { svg, png, alt, message } = await (await onNewPage())(file, progress, shown);
	return { svg, drawing: decoded(svg), png, alt, message };
};

const sea = `fill="${declared.get('--sea-wash')}"`;

test('the shared file is the whole picture the player sees, as a png', async () => {
	const { svg, png } = await shared();
	expect(png.name).toBe('tel-aviv.png');
	expect(png.type).toBe('image/png');
	expect(await png.text()).toBe(`1080x1350 ${svg}`);
});

test('the picture shows the score, the sea and one street in ink', async () => {
	const { drawing, alt } = await shared();
	expect(alt).toBe(`${plate.count} ${plate.unit} · ${plate.km} · ${plate.percent}`);
	expect(drawing).toContain('<g direction="ltr" text-anchor="start"');
	for (const shown of [plate.title, plate.count, `${plate.km} · ${plate.percent}`, plate.address])
		expect(drawing).toContain(`>${shown}<`);
	expect(drawing).toContain(`stroke="${declared.get('--street-named')}" stroke-width="9"`);
	expect(drawing).toContain(sea);
});

test('the text, the picture and its description count the same run, in the language on screen', async () => {
	const { drawing, alt, message } = await shared(
		undefined,
		true,
		{ ...run, beaches: [4, 24], hard: true },
		{ ...score, neighbourhoods: [16, 20], english: false }
	);
	expect(message).toBe(he.share_text(27.8, 3.7, 12, 'https://geo-games.test', true, 2));
	expect(alt).toBe(
		'12 רחובות במצב קשה · 27.8 ק״מ · 3.7% מהעיר · 2 שכונות שלמות · קו החוף: 2 מתוך 27'
	);
	expect(drawing).toContain('<g direction="rtl" text-anchor="start"');
	expect(drawing).toContain('>קו החוף: 2 מתוך 27<');
});

test('the picture carries its own fonts, since a picture cannot load files', async () => {
	const { drawing } = await shared();
	const sources = [...drawing.matchAll(/src:url\(([^)]*)\)/gu)].map(([, source]) => source);
	expect(sources).toHaveLength(3);
	expect(new Set(sources).size).toBe(3);
	for (const source of sources) expect(source).toMatch(/^data:font\/woff2;base64,\w/u);
});

test('the Hebrew letters are the last face of their family, so Chrome loads them before it calls the picture ready', async () => {
	const { drawing } = await shared();
	const ranges = [
		...drawing.matchAll(/font-family:'Frank Ruhl Libre'[^}]*unicode-range:([^},]*)/gu)
	].map(([, range]) => range);
	expect(ranges).toEqual(['U+0000-00FF', 'U+0590-05FF']);
});

test.each([
	['missing', () => new Response('', { status: 404 })],
	[
		'out of reach',
		() => {
			throw new TypeError('Failed to fetch');
		}
	]
])('with the coast file %s the picture is still shared, only with no sea', async (_, places) => {
	const { drawing } = await shared(places);
	expect(drawing).toContain(`>${plate.count}<`);
	expect(drawing).not.toContain(sea);
	expect(vi.mocked(dispatchEvent).mock.calls.map(([{ type }]) => type)).toEqual([
		'vite:preloadError'
	]);
});

test('with the coast and shapes files hanging the picture is shared after 4 s, only without what they add', async () => {
	vi.useFakeTimers({ toFake: ['setTimeout'] });
	const done = vi.fn<() => void>();
	const result = shared(never, true, run, { ...score, neighbourhoods: [16] }, never).finally(done);
	await vi.waitUntil(() => vi.getTimerCount() === 2, { interval: 1 });
	await vi.advanceTimersByTimeAsync(3900);
	expect(done).not.toHaveBeenCalled();
	await vi.advanceTimersByTimeAsync(100);
	vi.useRealTimers();
	const { drawing, png } = await result;
	expect(png.type).toBe('image/png');
	expect(drawing).toContain(`>${plate.count}<`);
	expect(drawing).not.toContain(sea);
	expect(drawing).not.toContain(`fill="${declared.get('--awake')}"`);
});

test('a browser that cannot make the png says so instead of sharing an empty file', async () => {
	await expect(shared(undefined, false)).rejects.toThrow('no png');
});

test('with a places file that cannot be read the picture is still shared', async () => {
	expect((await shared(() => new Response('{"features":[{}]}'))).png.type).toBe('image/png');
});

test('with a broken shapes file the picture is still shared, only with no colours', async () => {
	const { drawing } = await shared(undefined, true, run, { ...score, neighbourhoods: [16] });
	expect(drawing).toContain(`>${plate.count}<`);
	expect(drawing).toContain(sea);
	expect(drawing).not.toContain(`fill="${declared.get('--awake')}"`);
});
