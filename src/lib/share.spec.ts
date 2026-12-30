import { readFileSync } from 'node:fs';
import { expect, test, vi } from 'vitest';
import sample from './sample-streets.json';
import { picture } from './share';
import type { PlateText } from './share-picture';
import { unpack } from './streets';
import { en } from './strings';

const file = unpack(sample);
const [first] = file.streets.map((street) => street.code);
const plate: PlateText = {
	title: en.title,
	...en.share_picture(27.8, 3.7, 12),
	address: 'geo-games.pages.dev',
	dir: 'ltr',
	english: true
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

const shared = async (
	places: () => Response = () => new Response(readFileSync('static/places.json')),
	canDraw = true,
	given = plate
) => {
	vi.stubGlobal('fetch', (url: string) =>
		Promise.resolve(url).then((path) =>
			path.endsWith('places.json')
				? places()
				: new Response(path.endsWith('areas.json') ? '{}' : `font ${path}`)
		)
	);
	vi.stubGlobal('FileReader', Reader);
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
	const canvas = {
		width: 0,
		height: 0,
		painted: '',
		getContext: () => ({
			drawImage: ({ src }: { src: string }) => {
				canvas.painted = `${canvas.width}x${canvas.height} ${src}`;
			}
		}),
		toBlob: (done: (blob: Blob | null) => void) => done(canDraw ? new Blob([canvas.painted]) : null)
	};
	vi.stubGlobal('document', { documentElement: {}, createElement: () => canvas });
	vi.stubGlobal('getComputedStyle', () => ({
		getPropertyValue: (name: string) => declared.get(name) ?? ''
	}));
	const { svg, png } = await picture(file, [first ?? 0], given);
	return { svg, drawing: decoded(svg), png };
};

const sea = `fill="${declared.get('--sea-wash')}"`;

test('the shared file is the whole picture the player sees, as a png', async () => {
	const { svg, png } = await shared();
	expect(png.name).toBe('tel-aviv.png');
	expect(png.type).toBe('image/png');
	expect(await png.text()).toBe(`1080x1350 ${svg}`);
});

test('the picture shows the score, the sea and one street in ink', async () => {
	const { drawing } = await shared();
	for (const shown of [plate.title, plate.count, `${plate.km} · ${plate.percent}`, plate.address])
		expect(drawing).toContain(`>${shown}<`);
	expect(drawing).toContain(`stroke="${declared.get('--street-named')}" stroke-width="9"`);
	expect(drawing).toContain(sea);
});

test('the picture carries its own fonts, since a picture cannot load files', async () => {
	const { drawing } = await shared();
	const sources = [...drawing.matchAll(/src:url\(([^)]*)\)/gu)].map(([, source]) => source);
	expect(sources).toHaveLength(3);
	expect(new Set(sources).size).toBe(3);
	for (const source of sources) expect(source).toMatch(/^data:font\/woff2;base64,\w/u);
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
});

test('a browser that cannot make the png says so instead of sharing an empty file', async () => {
	await expect(shared(undefined, false)).rejects.toThrow('The picture could not be drawn');
});

test('with a broken shapes file the picture is still shared, only with no colours', async () => {
	const { drawing } = await shared(undefined, true, { ...plate, neighbourhoods: [16] });
	expect(drawing).toContain(`>${plate.count}<`);
	expect(drawing).toContain(sea);
	expect(drawing).not.toContain(`fill="${declared.get('--awake')}"`);
});
