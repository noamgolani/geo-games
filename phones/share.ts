import { writeFileSync } from 'node:fs';
import { he } from '../src/lib/strings.ts';
import { keep, pictures, publish, settled, until, type Phone } from './phone.ts';
import { changedShare, measured } from './png.ts';
import { shareFaults } from './verdict.ts';

declare global {
	var sharePicture: { type: string; address: string; offered: boolean } | undefined;
	var shareProblem: string | undefined;
}

const watchPictures = () => {
	const addressOf = URL.createObjectURL.bind(URL);
	URL.createObjectURL = (made) => {
		if (made instanceof File) {
			const reader = new FileReader();
			reader.addEventListener('load', () => {
				globalThis.sharePicture = {
					type: made.type,
					address: String(reader.result),
					offered: 'canShare' in navigator && navigator.canShare({ files: [made] })
				};
			});
			reader.readAsDataURL(made);
		}
		return addressOf(made);
	};
	addEventListener('unhandledrejection', ({ reason }) => {
		globalThis.shareProblem = String(reason);
	});
};

const line = () => document.querySelector<HTMLElement>('.strip p')?.innerText.trim();

const made = () => {
	const shown = document.querySelector<HTMLImageElement>('dialog[open] img');
	const picture = globalThis.sharePicture;
	const problem = globalThis.shareProblem;
	if (!problem && !(picture && shown?.complete)) return null;
	return { problem, picture, shownWidth: shown?.naturalWidth ?? 0 };
};

export const nameAnotherStreet = () => {
	const [allenby, benYehuda] = [4, 25];
	const next = localStorage.getItem('geo-games:progress')?.includes(`[${allenby}]`)
		? benYehuda
		: allenby;
	localStorage.setItem('geo-games:progress', JSON.stringify({ named: [next], beaches: [] }));
	return location.origin;
};

const take = async (phone: Phone, part: string) => {
	const picture = pictures(phone, part);
	try {
		await settled(phone);
		await phone.run(watchPictures);
		const before = await phone.run(line);
		const closed = await phone.screenshot();
		await phone.tapButton(he.share);
		const result = await until('the share picture is in its dialog', () => phone.run(made));
		if (!result.picture) throw new Error(`The share picture failed: ${result.problem}`);
		const { type, address, offered } = result.picture;
		const png = Buffer.from(address.slice(address.indexOf(',') + 1), 'base64');
		writeFileSync(`phones/results/${phone.name}-${part}-picture.png`, png);
		const file = measured(type, png);
		console.log(part, file);
		await until(
			'the dialog is on the screen of the phone',
			async () => changedShare(closed, await phone.screenshot()) > 0.3,
			20
		);
		await picture('dialog');
		const after = await phone.run(line);
		return publish(phone, part, {
			about: phone.about,
			faults: [
				...shareFaults(file),
				...(result.shownWidth === 0 ? ['the dialog shows no picture'] : []),
				...(result.problem ? [`the page reports "${result.problem}"`] : []),
				...(after === before ? [] : [`the line under the text box changed to "${after}"`])
			],
			file,
			shownWidth: result.shownWidth,
			shareSheetOffered: offered
		});
	} catch (error) {
		await picture('failed').catch(console.error);
		throw error;
	}
};

export const share = async (phone: Phone) => {
	const found = await take(phone, 'share-1');
	for (const part of ['share-2', 'share-3']) {
		await keep(phone, nameAnotherStreet);
		await phone.open();
		found.push(...(await take(phone, part)));
	}
	return found;
};
