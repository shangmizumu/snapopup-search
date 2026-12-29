/*

Script that controls how the SSS options page works. Its job is to load the user's settings,
handle dynamic page elements based on that, respond to user input, and detect changes
to the UI that need to be saved back into settings.

How to add a new setting:

- swift-selection-search.ts
	- Add variable to "class Settings".
	- Add its default value to "const defaultSettings".
	- Add it to "function runBackwardsCompatibilityUpdates" and write down the first SSS version where the setting is going to exist.
		- If you don't know, don't worry, it will be filled later.
	- [extra] If needed, add it to "class ActivationSettings" and "function getActivationSettingsForContentScript"
		- This is necessary if the setting affects something that happens before the popup shows up.
- settings.html
	- Create a new setting.
	- [extra] If it depends on another setting, add "hidden" (and perhaps "indent") as a class.
- settings.ts
	- [extra] If it depends on another setting, add both to "const page" object.
	- [extra] If it depends on another setting, add the relation to the "updateSetting" function.
- page-script.ts
	- Implement! (Unless it's not a setting that affects the page script, of course. ;))

*/

var Sortable;	// avoid TS compilation errors but still get working JS code

namespace SSS_Settings
{
	// NOTE: When adding new references, keep the same order used in the settings page, roughly divided by section.
	const page = {
		engines: undefined,
		inputs: undefined,

		toggleDarkMode: undefined,

		addEngineButton: undefined,
		addGroupButton: undefined,
		addSeparatorButton: undefined,
		importBrowserEnginesButton: undefined,
		resetSearchEnginesButton: undefined,

		minSelectedCharacters: undefined,
		maxSelectedCharacters: undefined,
		popupDelay: undefined,
		middleMouseSelectionClickMargin: undefined,
		websiteBlocklist: undefined,

		selectionTextFieldLocation: undefined,
		nPopupIconsPerRow: undefined,
		iconAlignmentInGrid: undefined,
		popupBackgroundColorPicker: undefined,
		popupBackgroundColor: undefined,
		popupHighlightColorPicker: undefined,
		popupHighlightColor: undefined,
		popupBorderColorPicker: undefined,
		popupBorderColor: undefined,
		popupInputColorPicker: undefined,
		popupInputColor: undefined,
		longPressDurationSeconds: undefined,
		multiSearchEngines: undefined,

		useCustomPopupCSS: undefined,
		customPopupCSS: undefined,

		popupAnimationEasing: undefined,
		popupAnimationCustomEasing: undefined,
		translatePanelProvider: undefined,
		translatePanelApiKey: undefined,
		aiProvider: undefined,
		aiApiKey: undefined,
		aiModel: undefined,
		aiBaseUrl: undefined,
		aiProviderNote: undefined,
		aiEndpointPreview: undefined,
		imageSearchEngines: undefined,
		popupBlurAmount: undefined,
		popupVisualStyle: undefined,
		enableImageSearch: undefined,
		useDarkModeInOptionsPage: undefined,

		exportSettingsToFileButton: undefined,
		importSettingsFromFileButton: undefined,
		importSettingsFromFileButton_real: undefined,
		saveSettingsToSyncButton: undefined,
		loadSettingsFromSyncButton: undefined,

		resetSettingsButton: undefined,
	};

	class EncodingGroup
	{
		constructor(public name: string, public encodings: string[][]) { }
	}

	// https://github.com/ashtuchkin/iconv-lite/wiki/Supported-Encodings
	const encodings: EncodingGroup[] =
	[
		new EncodingGroup("Native", [
			[ "Default (UTF-8)", "utf8" ],
			[ "UCS2", "ucs2" ],
			[ "ASCII", "ascii" ],
			// [ "Binary", "binary" ],
			// [ "Base64", "base64" ],
			// [ "Hex", "hex" ],
		]),
		new EncodingGroup("ISO codepages", [
			[ "ISO-8859-1 (Latin-1)", "iso88591" ],
			[ "ISO-8859-16 (Latin-10)", "iso885916" ],
		]),
		new EncodingGroup("Cyrillic (Russia, Ukraine)", [
			[ "KOI8-R", "koi8r" ],
			[ "KOI8-U", "koi8u" ],
			[ "KOI8-RU", "koi8ru" ],
			[ "KOI8-T", "koi8t" ],
			[ "Windows-1251", "windows1251" ],
		]),
		new EncodingGroup("Chinese (China)", [
			[ "GBK", "gbk" ],
			[ "GB 18030", "gb18030" ],
			[ "EUC-CN", "euccn" ],
		]),
		new EncodingGroup("Chinese (Taiwan, Hong Kong)", [
			[ "Big5", "big5" ],
			[ "Code page 950", "cp950" ],
		]),
		new EncodingGroup("Japanese", [
			[ "Shift JIS", "shiftjis" ],
			[ "EUC-JP", "eucjp" ],
		]),
		new EncodingGroup("Korean", [
			[ "EUC-KR", "euckr" ],
		]),
	];

	let settings: SSS.Settings;
	let hasPageLoaded: boolean = false;

	function tr(text: string): string
	{
		return typeof I18n !== "undefined" ? I18n.t(text) : text;
	}
	let isFocused: boolean = true;
	let isPendingSettings: boolean = false;

	let DEBUG;
	let log;

	let sssIcons: { [id: string] : SSS.SSSIconDefinition; };
	let defaultSettings: SSS.Settings;
	let browserVersion: number;	// unused for now, but we may want it to control compatibility
	let hasDOMContentLoaded: boolean = false;

	document.addEventListener("DOMContentLoaded", onDOMContentLoaded);

	// ask all needed information from the background script (can't use browser.extension.getBackgroundPage() in private mode, so it has to be this way)

	browser.runtime.sendMessage({ type: "getDataForSettingsPage" }).then(
		data => {
			DEBUG = data.DEBUG;
			browserVersion = data.browserVersion;
			sssIcons = data.sssIcons;
			defaultSettings = data.defaultSettings;

			// now we can initialize things

			if (DEBUG) {
				log = console.log;
			}

			// Load settings. The last of either onSettingsAcquired and onPageLoaded will update the UI with the loaded settings.
			browser.storage.local.get().then(onSettingsAcquired, getErrorHandler("Error getting settings in settings page."));
			browser.storage.onChanged.addListener(onSettingsChanged);

			// if DOM already loaded by now, setup page
			if (hasDOMContentLoaded) {
				onPageLoaded();
			}
			// if it isn't, set up page when DOM loads (onDOMContentLoaded)
		},
		getErrorHandler("Error sending getDataForSettingsPage message from settings.")
	);

	// default error handler for promises
	function getErrorHandler(text: string): (reason: any) => void
	{
		if (DEBUG) {
			return error => { log(`${text} (${error})`); };
		} else {
			return undefined;
		}
	}

	async function createDefaultEngine(engine: SSS.SearchEngine): Promise<SSS.SearchEngine>
	{
		engine.uniqueId = await browser.runtime.sendMessage({ type: "generateUniqueEngineId" });
		engine.isEnabled = true;
		engine.isEnabledInContextMenu = true;
		return engine;
	}

	// adds to SSS all engines from the browser (these are special and contain very little information)
	async function addBrowserEnginesToEnginesList(browserSearchEngines: browser.search.SearchEngine[])
	{
		// "hash set" of search URLs (will help avoiding duplicates of previously imported browser engines)
		const names = {};
		for (const engine of settings.searchEngines) {
			if (engine.type === SSS.SearchEngineType.BrowserSearchApi) {
				names[(engine as SSS.SearchEngine_BrowserSearchApi).name] = true;
			}
		}

		let nAddedEngines = 0;

		// add all browser search engines
		for (const browserSearchEngine of browserSearchEngines)
		{
			// avoid duplicates if this browser engine is already in the "hash set"
			if (names.hasOwnProperty(browserSearchEngine.name)) continue;

			// create an engine object compatible with class SearchEngine_BrowserSearchApi
			settings.searchEngines.push(await createDefaultEngine({
				type: SSS.SearchEngineType.BrowserSearchApi,
				name: browserSearchEngine.name,
				iconUrl: browserSearchEngine.favIconUrl ?? "",
			} as SSS.SearchEngine_BrowserSearchApi));

			nAddedEngines++;
		}

		if (nAddedEngines == 0) {
			alert(tr("No new engines were added."));
		}
	}

	// Gets the image data (base64 data:image) from the URL of an image, so that web pages never load remote icons.
	// Downloads the image, scales it down if needed, draws it to a canvas and gets the resulting pixel data.
	// The extension page's host permission lets fetch() read hosts that send no CORS headers, which an
	// <img crossOrigin> load could not cache; the request carries no cookies and no referrer.
	async function getDataUriFromImgUrl(imageUrl: string, callback: (dataUri: string) => void): Promise<void>
	{
		let objectUrl: string = null;
		const abort = new AbortController();
		const timeout = setTimeout(() => abort.abort(), 10000);
		try {
			const response = await fetch(imageUrl, {
				credentials: "omit", referrerPolicy: "no-referrer", cache: "force-cache", signal: abort.signal
			});
			if (!response.ok) throw new Error("HTTP " + response.status);
			const blob = await response.blob();
			// Some servers send icons without a type or as octet-stream; decoding below is the real check.
			if (blob.type && !blob.type.startsWith("image/") && blob.type !== "application/octet-stream") {
				throw new Error("Not an image: " + blob.type);
			}
			objectUrl = URL.createObjectURL(blob);
			const img = new Image();
			await new Promise((resolve, reject) => {
				img.onload = resolve;
				img.onerror = () => reject(new Error("Image decoding failed"));
				img.src = objectUrl;
			});
			callback(drawIconToDataUri(img));
		} catch (error) {
			console.warn("SSS: Could not cache engine icon " + imageUrl, error);
		} finally {
			clearTimeout(timeout);
			if (objectUrl) URL.revokeObjectURL(objectUrl);
		}
	}

	function drawIconToDataUri(img: HTMLImageElement): string
	{
		// e.g. an SVG without intrinsic size; caching it would store an empty "data:," image
		if (img.width <= 0 || img.height <= 0) throw new Error("Invalid image size " + img.width + "x" + img.height);

		const maxSize = 192;
		let width;
		let height;
		let xPos = 0;
		let yPos = 0;

		// Scale image to smaller icon if needed (always keep aspect ratio).
		// We don't want stored SSS icons to take a lot of space.
		if (img.width > img.height) {
			width = Math.min(maxSize, img.width);
			height = width * img.height / img.width;
			yPos = (width - height) / 2;
		} else if (img.height > img.width) {
			height = Math.min(maxSize, img.height);
			width = height * img.width / img.height;
			xPos = (height - width) / 2;
		} else {
			width = Math.min(maxSize, img.width);
			height = width;
		}

		if (DEBUG) { log(img.width + "x" + img.height + " became " + width + "x" + height); }

		// canvas is always a square (using larger dimension)
		const canvas = document.createElement("canvas");
		canvas.width = canvas.height = Math.max(width, height);

		// draw image with size and position defined above
		const ctx = canvas.getContext("2d");
		if (!ctx) throw new Error("Canvas 2D context is unavailable");
		ctx.drawImage(img, xPos, yPos, width, height);

		// finally get the image data (base64 data:image)
		const dataURL = canvas.toDataURL();
		if (DEBUG) { log(dataURL.length); }
		return dataURL;
	}

	function onDOMContentLoaded()
	{
		// if we have the defaultSettings already, it means we have everything from the background script
		if (defaultSettings !== undefined) {
			onPageLoaded();
		}
		hasDOMContentLoaded = true;
	}

	function setGroupIconColor(iconCanvas: HTMLCanvasElement, colorAsString: string)
	{
		const iconSize: number = iconCanvas.width;	// same as height

		const ctx = iconCanvas.getContext("2d");
		ctx.clearRect(0, 0, iconSize, iconSize);
		ctx.beginPath();
		ctx.arc(iconSize/2, iconSize/2, iconSize/2, 0, 2 * Math.PI); // (centerX, centerY, radius, startAngle, endAngle)

		// Apply a random color to the icon whenever a group is created. If editing, apply the color that was saved before.
		ctx.fillStyle = colorAsString;
		ctx.fill();
	}

	// generates a random color string like #f6592b
	function generateRandomColorAsString(): string
	{
		function channelToHex(channel) {
			const hex = channel.toString(16);
			return hex.length == 2 ? hex : "0" + hex;	// pad with zero if needed
		}

		return "#" + channelToHex(Math.floor(Math.random() * 256))
				   + channelToHex(Math.floor(Math.random() * 256))
				   + channelToHex(Math.floor(Math.random() * 256));
	}

	// This is called to either create or edit a group.
	// When editing, we pass the group as a parameter.
	function showGroupPopup(groupEngineToEdit: SSS.SearchEngine_Group = null)
	{
		const groupEnginePopup = document.querySelector("#group-popup") as HTMLDivElement;
		groupEnginePopup.classList.remove("hidden");

		// This div overlays the whole page while the popup is showing. Clicking it hides the popup.
		const backgroundDiv = document.querySelector("#group-background-div") as HTMLDivElement;
		backgroundDiv.onclick = _ => hideGroupPopup();

		// Prevent body from scrolling in the background.
		document.body.style.overflow = "hidden";

		const isEditing: boolean = groupEngineToEdit !== null;

		// This array stores the engines that are selected for the group.
		const groupEngineUniqueIds: string[] = isEditing ? [...groupEngineToEdit.enginesUniqueIds] : [];

		// Group icon can be an image or a canvas. We get both elements and use whichever is needed later.
		const groupIconAsImage: HTMLImageElement = document.querySelector("#group-icon-img") as HTMLImageElement;
		const groupIconAsCanvas: HTMLCanvasElement = document.querySelector("#group-icon-canvas") as HTMLCanvasElement;

		const groupColorPicker = document.querySelector("#group-color-picker") as HTMLInputElement;
		let color: string = isEditing ? groupEngineToEdit.color : generateRandomColorAsString();
		let wasIconModifiedByUser: boolean = isEditing && !groupEngineToEdit.iconUrl.startsWith("data:image/png");

		if (wasIconModifiedByUser)
		{
			groupIconAsImage.classList.remove("hidden");
			groupIconAsImage.src = groupEngineToEdit.iconUrl;

			// Implement onclick to ask for confirmation if the icon was hand-modified by the user.
			groupColorPicker.onclick = ev => {
				if (!wasIconModifiedByUser) return;

				if (confirm(tr("Revert to the default icon?"))) {
					groupIconAsImage.classList.add("hidden");
					groupIconAsCanvas.classList.remove("hidden");
					setGroupIconColor(groupIconAsCanvas, color);
					groupColorPicker.value = color;
					wasIconModifiedByUser = false;
				} else {
					ev.preventDefault();
				}
			};
		}
		else
		{
			groupIconAsCanvas.classList.remove("hidden");
			setGroupIconColor(groupIconAsCanvas, color);
			groupColorPicker.value = color;
		}

		groupColorPicker.oninput = _ => {
			color = groupColorPicker.value;
			setGroupIconColor(groupIconAsCanvas, color);
		};

		const groupTitleField = document.querySelector("#group-title-field") as HTMLInputElement;
		groupTitleField.placeholder = tr("Group name");
		groupTitleField.value = isEditing ? groupEngineToEdit.name : "";
		groupTitleField.focus();

		// This stores the rows (node) of the selected engines.
		// Useful when editing a group, to show the engines in the exact order
		// the user selected them when creating it.
		const engineRows = [];

		const selectedEnginesContainer = document.querySelector("#group-selected-engines-container") as HTMLDivElement;		// for engines in the group
		selectedEnginesContainer.dataset.emptyText = typeof I18n !== "undefined"
			? I18n.t("Choose the engines that will belong to this group:")
			: "Choose the engines that will belong to this group:";
		const availableEnginesContainer = document.querySelector("#group-available-engines-container") as HTMLDivElement;	// for engines NOT in the group
		const engineRowTemplate = document.querySelector("#group-engines-list-row-template") as HTMLTemplateElement;	// will be cloned for each engine to create in the list

		const availableEngines = settings.searchEngines.filter(e => e !== groupEngineToEdit && e.type !== SSS.SearchEngineType.SSS && e.type !== SSS.SearchEngineType.BrowserSearchApi);

		for (let i = 0; i < availableEngines.length; i++)
		{
			const engine = availableEngines[i];

			const groupEnginesListRow = engineRowTemplate.content.firstElementChild.cloneNode(true) as HTMLDivElement;

			// HACK-ish. Saves the index to use later when removing the engine from the group and adding it to the available engines again.
			groupEnginesListRow["engineIndex"] = i;

			const dragger = groupEnginesListRow.querySelector(".engine-dragger") as HTMLDivElement;
			dragger.style.display = "none"; // The dragger will only show for the selected engines.

			// When editing, check the engines that are already on the group.
			let isSelected: boolean = isEditing && groupEngineUniqueIds.indexOf(engine.uniqueId) > -1;

			// Clicking on the row itself selects the engine.
			groupEnginesListRow.onclick = _ => {
				if (isSelected) return;

				// if adding a group to this group, make sure it doesn't contain this group (directly or indirectly), as it would create a cycle
				if (isEditing && engine.type === SSS.SearchEngineType.Group)
				{
					// recursively search the clicked group for the engine we're editing
					function findRecursively(groupEngine: SSS.SearchEngine_Group, engineToFind: SSS.SearchEngine): boolean
					{
						for (const engineId of (groupEngine as SSS.SearchEngine_Group).enginesUniqueIds)
						{
							const engine = settings.searchEngines.find(eng => eng.uniqueId === engineId);

							if (engine.type === SSS.SearchEngineType.Group) {
								if (engine === engineToFind) return true;
								if (findRecursively(engine as SSS.SearchEngine_Group, engineToFind)) return true;
							}
						}
						return false;
					}

					if (findRecursively(engine as SSS.SearchEngine_Group, groupEngineToEdit)) {
						alert(tr("Adding this group engine would create an infinite cycle, since it contains (directly or indirectly) the group you're currently editing. You can't do that! ;)"))
						return;
					}
				}

				isSelected = true;

				groupEngineUniqueIds.push(engine.uniqueId);
				dragger.style.display = "block";

				// The first selected engine will be the main one and stays at the top of the list.
				// All the others will be appended after the last selected.
				selectedEnginesContainer.appendChild(groupEnginesListRow);
				saveButton.disabled = false;
			};

			const engineIconImg = groupEnginesListRow.querySelector(".engine-icon-img > img") as HTMLImageElement;
			setupEngineIconImg(engine, engineIconImg);

			const engineName = groupEnginesListRow.querySelector(".engine-in-group-name") as HTMLSpanElement;
			engineName.textContent = (engine as SSS.SearchEngine_NonSSS).name;

			const deleteButton = groupEnginesListRow.querySelector(".group-remove-engine-button > input") as HTMLInputElement;
			deleteButton.onclick = ev => {
				const index = groupEngineUniqueIds.indexOf(engine.uniqueId);
				groupEngineUniqueIds.splice(index, 1);

				// Find the correct place to insert the engine back in the available engines list,
				// even if other engines were removed from there in the meantime.
				const engineIndex = groupEnginesListRow["engineIndex"];
				let wasInserted = false;

				for (const child of availableEnginesContainer.children)
				{
					if (child["engineIndex"] > engineIndex) {
						availableEnginesContainer.insertBefore(groupEnginesListRow, child);
						wasInserted = true;
						break;
					}
				}

				if (!wasInserted) {
					availableEnginesContainer.appendChild(groupEnginesListRow);
				}

				dragger.style.display = "none";
				isSelected = false;
				saveButton.disabled = groupEngineUniqueIds.length === 0;

				ev.stopPropagation();	// block parent from also receiving click and selecting the engine again
			};

			if (isSelected) {
				// engineRows stores the rows in the same order the engines were selected
				// which is the same order in groupEngines. This allows the user to
				// change the position of the engines according to their needs.
				engineRows[groupEngineUniqueIds.indexOf(engine.uniqueId)] = groupEnginesListRow;
				dragger.style.display = "block"; // Show dragger only for the selected engines
			}

			availableEnginesContainer.appendChild(groupEnginesListRow);
		}

		// When editing, place the engines of the group at the top of the list.
		selectedEnginesContainer.append(...engineRows);

		/* ---- Popup footer ---- */
		const cancelButton = document.querySelector("#group-popup-cancel-button") as HTMLInputElement;
		cancelButton.onclick = _ => hideGroupPopup();

		const saveButton = document.querySelector("#group-popup-save-button") as HTMLInputElement;
		saveButton.disabled = groupEngineUniqueIds.length === 0;
		saveButton.onclick = async _ => {
			const groupName = groupTitleField.value.length > 0 ? groupTitleField.value : groupEngineToEdit?.name || "Group";
			const iconUrl: string = wasIconModifiedByUser ? groupIconAsImage.src : groupIconAsCanvas.toDataURL();
			const groupData = {
				name: groupName,
				enginesUniqueIds: groupEngineUniqueIds,
				iconUrl: iconUrl,
				color: color,
				type: SSS.SearchEngineType.Group,
			};

			if (groupEngineToEdit) {
				Object.assign(groupEngineToEdit, groupData);
			} else {
				settings.searchEngines.push(await createDefaultEngine(groupData as SSS.SearchEngine_Group));
			}

			saveSettings({ searchEngines: settings.searchEngines });
			updateUIWithSettings();
			hideGroupPopup();
		};

		// setup draggable elements to be able to sort engines
		const groupPopupSortableManager = Sortable.create(selectedEnginesContainer, {
			handle: ".engine-dragger",
			onEnd: ev => {
				groupEngineUniqueIds.splice(ev.newIndex, 0, groupEngineUniqueIds.splice(ev.oldIndex, 1)[0]);
			},
		});

		groupEnginePopup.onkeydown = ev => {
			switch (ev.key) {
				case "Escape":
					hideGroupPopup();
					break;
				case "Enter":
					saveButton.click();
					break;
			}
		};

		function hideGroupPopup()
		{
			// Hide the popup
			groupEnginePopup.classList.add("hidden");

			selectedEnginesContainer.innerHTML = "";
			availableEnginesContainer.innerHTML = "";

			groupIconAsImage.classList.add("hidden");
			groupIconAsCanvas.classList.add("hidden");

			groupPopupSortableManager.destroy();

			// Make body scrollable again.
			document.body.style.overflow = "auto";
		}
	}

	// main setup for settings page, called when page loads
	function onPageLoaded()
	{
		// save all form elements for easy access

		page.engines = document.querySelector("#engines");
		page.aiProviderNote = document.querySelector("#aiProviderNote");
		page.aiEndpointPreview = document.querySelector("#aiEndpointPreview");

		for (const toggle of Array.from(document.querySelectorAll(".secret-toggle")) as HTMLButtonElement[]) {
			const targetName = toggle.dataset.secretTarget;
			const input = document.querySelector(`[name="${targetName}"]`) as HTMLInputElement;
			if (!input) continue;
			toggle.addEventListener("click", () => {
				const reveal = input.type === "password";
				input.type = reveal ? "text" : "password";
				toggle.textContent = tr(reveal ? "Hide" : "Show");
				toggle.setAttribute("aria-pressed", reveal ? "true" : "false");
			});
			toggle.textContent = tr("Show");
			toggle.setAttribute("aria-pressed", "false");
		}
		page.imageSearchEngines = document.querySelector("#image-search-engines");
		page.multiSearchEngines = document.querySelector("#multi-search-engines");
		page.inputs = document.querySelectorAll("input, select, textarea");

		for (const item of page.inputs) {
			page[item.name] = item;
		}

		if (typeof Sortable !== "undefined" && page.imageSearchEngines) {
			Sortable.create(page.imageSearchEngines, {
				handle: ".engine-dragger",
				onEnd: ev => {
					if (ev.oldIndex === ev.newIndex) return;
					const moved = settings.imageSearchEngines.splice(ev.oldIndex, 1)[0];
					settings.imageSearchEngines.splice(ev.newIndex, 0, moved);
					saveSettings({ imageSearchEngines: settings.imageSearchEngines });
					updateUIWithSettings();
				},
			});
		}

		// register change event for anything in the form

		const container: any = document.querySelector("#settings");

		container.onchange = ev => {
			const item = ev.target;

			if (DEBUG) { log("onFormChanged target: " + item.name + ", value: " + item.value); }

			// special things in the options page need special code

			if (item.name === "aiProvider") {
				switchAiProvider(item.value);
				return;
			}
			if (item.name === "importSettingsFromFileButton_real")
			{
				const reader = new FileReader();
				reader.onload = _ => {
					const importedSettings = JSON.parse(reader.result as string);
					importSettings(importedSettings);
					// alert("All settings were imported!");
				};
				reader.readAsText(ev.target.files[0]);
			}
			// otherwise, if not a "special thing", this is a field
			else {
				saveElementValueToSettings(item, true);
			}
		};

		page.importBrowserEnginesButton.onclick = async _ =>
		{
			if (confirm(tr("Really import your browser's search engines?")))
			{
				const browserSearchEngines: browser.search.SearchEngine[] = await browser.search.get();
				if (DEBUG) { log(browserSearchEngines); }

				await addBrowserEnginesToEnginesList(browserSearchEngines);
				updateUIWithSettings();
				saveSettings({ searchEngines: settings.searchEngines });
			}
		}

		page.exportSettingsToFileButton.onclick = _ =>
		{
			if (BrowserCompat.isChrome) {
				const blob = runActionOnDietSettings(settings, value => new Blob([JSON.stringify(value)], { type: "application/json" }), settings.includeSecretsInBackups === true);
				const url = URL.createObjectURL(blob);
				const anchor = document.createElement("a");
				anchor.href = url;
				anchor.download = "Snapopup Search settings backup (" + new Date().toJSON().replace(/:/g, ".") + ").json";
				document.body.appendChild(anchor);
				anchor.click();
				anchor.remove();
				setTimeout(() => URL.revokeObjectURL(url), 60000);
				return;
			}
			// to save as a file we need the "downloads permission"
			browser.permissions.request({ permissions: ["downloads"] }).then(wasPermissionGranted =>
			{
				if (!wasPermissionGranted) {
					alert(tr("Sorry, you cannot export your file without the \"Downloads\" permission! I know it's weird, but it's really needed. :("));
					return;
				}

				// remove useless stuff that doesn't need to be stored
				var blob = runActionOnDietSettings(settings, (settings: SSS.Settings) => new Blob([JSON.stringify(settings)]), settings.includeSecretsInBackups === true);
				// save with current date and time
				const filename = "Snapopup Search settings backup (" + new Date(Date.now()).toJSON().replace(/:/g, ".") + ").json";

				browser.downloads.download({
					"saveAs": true,
					"url": URL.createObjectURL(blob),
					"filename": filename,
				});
			});
		};
		if (!BrowserCompat.supportsBrowserSearch) {
			page.importBrowserEnginesButton.hidden = true;
			page.importBrowserEnginesButton.style.display = "none";
			const notice = document.createElement("p");
			notice.textContent = typeof I18n !== "undefined"
				? I18n.t("Chrome: add search engines using URL templates. Firefox browser-managed engines are preserved in backups but cannot run here.")
				: "Chrome: add search engines using URL templates. Firefox browser-managed engines are preserved in backups but cannot run here.";
			page.importBrowserEnginesButton.parentNode.insertBefore(notice, page.importBrowserEnginesButton);

			const saveDesc = page.saveSettingsToSyncButton?.closest(".setting")?.querySelector(".setting-description");
			if (saveDesc) {
				saveDesc.innerHTML = 'Saves all Snapopup Search options and engines in browser sync. This does not force upload, so you may have to wait for your browser to sync. Syncing only happens if you are signed in to your browser and sync of extensions is enabled. <span class="warn-when-over-storage-limit">Beware that storage size should be below 100KB for this to work. If above the limit, start by deleting any "data:image" URLs in your engines, or any other extremely long URLs.</span> Estimate size is not exact, so it may still work if above the limit, or fail if below it.';
				saveDesc.setAttribute("data-i18n-zh", '将所有闪弹快搜选项和引擎保存到浏览器同步。这不会强制上传，你可能需要等待浏览器同步。只有在已登录浏览器并启用扩展同步时才会同步。<span class="warn-when-over-storage-limit">注意：存储大小需低于 100KB 才能正常工作。如果超出限制，请先删除引擎中任何 "data:image" URL 或其他极长的 URL。</span> 估算值并不精确，因此略超限时仍可能成功，低于限制时也可能失败。');
			}
			const loadDesc = page.loadSettingsFromSyncButton?.closest(".setting")?.querySelector(".setting-description");
			if (loadDesc) {
				loadDesc.textContent = "Downloads previously saved Snapopup Search options and engines from browser sync. This will override all existing options and engines!";
			}
		}

		// There are two elements for the import button: a button for display and the actual "real" button that lets the user pick the file.
		// This is done because the file picker button can't be formatted and would look very ugly.
		// When we click the visual one, we want to call the real one.
		page.importSettingsFromFileButton.onclick = _ => page.importSettingsFromFileButton_real.click();

		// register events for specific behaviour when certain fields change (color pickers change their text and vice versa)
		page.popupBackgroundColorPicker.oninput = _ => updateColorText  (page.popupBackgroundColor,       page.popupBackgroundColorPicker.value);
		page.popupBackgroundColor.oninput       = _ => updatePickerColor(page.popupBackgroundColorPicker, page.popupBackgroundColor.value);
		page.popupHighlightColorPicker.oninput  = _ => updateColorText  (page.popupHighlightColor,        page.popupHighlightColorPicker.value);
		page.popupHighlightColor.oninput        = _ => updatePickerColor(page.popupHighlightColorPicker,  page.popupHighlightColor.value);
		if (page.popupBorderColorPicker) {
			page.popupBorderColorPicker.oninput = _ => updateColorText  (page.popupBorderColor,        page.popupBorderColorPicker.value);
		}
		if (page.popupBorderColor) {
			page.popupBorderColor.oninput = _ => updatePickerColor(page.popupBorderColorPicker, page.popupBorderColor.value);
		}
		if (page.popupInputColorPicker) {
			page.popupInputColorPicker.oninput = _ => updateColorText  (page.popupInputColor,        page.popupInputColorPicker.value);
		}
		if (page.popupInputColor) {
			page.popupInputColor.oninput = _ => updatePickerColor(page.popupInputColorPicker, page.popupInputColor.value);
		}

		// this should use "onfocus" instead of "onclick" but permissions.request can only be called on user input... (it still works with onfocus, but prints errors)
		page.websiteBlocklist.onclick = _ => {
			// to use the website blocklist we need the tabs permission
			browser.permissions.request({ permissions: ["tabs"] }).then(wasPermissionGranted =>
			{
				if (!wasPermissionGranted) {
					page.websiteBlocklist.blur();	// remove focus
					alert(tr("Sorry, the website blocklist won't work without the \"Tabs\" permission!"));
				}
			});
		};

		// setup the "Reset to default" button at the bottom of each section, which resets all options in that section

		for (const resetButton of document.querySelectorAll(".section-reset-button") as NodeListOf<HTMLElement>)
		{
			resetButton.onclick = _ => {
				const section = resetButton.closest(".section");
				const sectionName = section.querySelector(".section-name").textContent;

				if (!confirm(tr('Really reset all options in "{section}" to their default values?').replace("{section}", sectionName))) return;

				// register the changes and save in storage
				const changes = {};
				const formElements = section.querySelectorAll(".setting-input") as NodeListOf<HTMLFormElement>;

				for (const formElement of formElements)
				{
					const settingName = formElement.name;
					if (!(settingName in defaultSettings)) continue;

					const defaultValue = defaultSettings[settingName];
					settings[settingName] = defaultValue;
					changes[settingName] = defaultValue;

					loadSettingValueIntoElement(formElement);
				}

				if (section && section.id === "section_popupBehaviour") {
					settings.multiSearchEngineIds = defaultSettings.multiSearchEngineIds;
					changes["multiSearchEngineIds"] = defaultSettings.multiSearchEngineIds;
				}
				if (section && section.id === "section_searchAiTranslatePanel") {
					settings.aiProviderProfiles = {};
					changes["aiProviderProfiles"] = {};
				}

				saveSettings(changes);
				calculateAndShowSettingsSize();
			};
		}

		// side navigation: one section is shown at a time, picked from the nav (the URL hash names it)

		setupSectionNavigation();

		if (typeof I18n !== "undefined") I18n.autoTranslate(document.body);

		// show platform-specific sections (some info on the page is related to a specific OS and should only appear in that OS)

		browser.runtime.getPlatformInfo().then(info => {
			let platformSpecificElements;

			switch (info.os)
			{
				case "android":
				case "cros":
				case "linux":
				case "openbsd":
					platformSpecificElements = document.querySelectorAll(".os-linux");
					break;
				case "mac":
					platformSpecificElements = document.querySelectorAll(".os-mac");
					break;
				case "win":
				default:
					platformSpecificElements = document.querySelectorAll(".os-windows");
					break;
			}

			for (const elem of platformSpecificElements) {
				elem.style.display = "inline";
			}
		});

		// entering/leaving settings page

		window.onfocus = _ => {
			// if settings changed while page was not focused, reload settings and UI
			if (isPendingSettings) {
				browser.storage.local.get().then(onSettingsAcquired, getErrorHandler("Error getting settings in settings page."));
			}
			isFocused = true;
		};

		window.onblur = _ => {
			isFocused = false;
		};

		// register events for more button clicks

		page.toggleDarkMode.setDarkModeState = enable => {
			if (enable) {
				document.body.classList.add("dark");
			} else {
				document.body.classList.remove("dark");
			}
			// m3e theme tokens follow the system scheme unless data-theme forces one
			document.documentElement.dataset.theme = enable ? "dark" : "light";
		};

		page.toggleDarkMode.onclick = _ => {
			settings.useDarkModeInOptionsPage = !settings.useDarkModeInOptionsPage;
			page.toggleDarkMode.setDarkModeState(settings.useDarkModeInOptionsPage);
			if (page.useDarkModeInOptionsPage) page.useDarkModeInOptionsPage.checked = settings.useDarkModeInOptionsPage;

			saveSettings({ useDarkModeInOptionsPage: settings.useDarkModeInOptionsPage });
		};

		page.addEngineButton.onclick = async _ => {
			const searchUrl = "https://www.google.com/search?q={searchTerms}";	// use google as an example
			const iconUrl = getIconUrlFromSearchUrl(searchUrl);	// by default try to get a favicon for the domain

			settings.searchEngines.push(await createDefaultEngine({
				type: SSS.SearchEngineType.Custom,
				name: "New Search Engine",
				searchUrl: searchUrl,
				iconUrl: iconUrl
			} as SSS.SearchEngine_Custom));

			saveSettings({ searchEngines: settings.searchEngines });
			updateUIWithSettings();
		};

		page.addGroupButton.onclick = _ => {
			showGroupPopup();
		};

		page.addSeparatorButton.onclick = async _ => {
			settings.searchEngines.push(await createDefaultEngine({
				type: SSS.SearchEngineType.SSS,
				id: "separator",
			} as SSS.SearchEngine_SSS));

			saveSettings({ searchEngines: settings.searchEngines });
			updateUIWithSettings();
		};

		// saves settings to Firefox Sync
		page.saveSettingsToSyncButton.onclick = async _ => {
			if (DEBUG) { log("saving!"); }

			// remove useless stuff that doesn't need to be stored
			var settingsStr = runActionOnDietSettings(settings, (settings: SSS.Settings) => JSON.stringify(settings), settings.includeSecretsInBackups === true);

			// divide into different fields so as not to trigger Firefox's "Maximum bytes per object exceeded ([number of bytes] > 16384 Bytes.)"
			const chunks = {};
			let chunkIndex = 0;
			for (let i = 0, length = settingsStr.length; i < length; i += 1000, chunkIndex++) {
				chunks["p"+chunkIndex] = settingsStr.substring(i, i + 1000);
			}

			// write the new chunks first and only then remove leftover chunks from an older, larger save,
			// so that a failed upload (e.g. quota exceeded) doesn't wipe the previously synced data
			// (the button is disabled meanwhile so that overlapping saves can't delete each other's chunks)
			page.saveSettingsToSyncButton.disabled = true;
			try {
				const existingKeys = Object.keys(await browser.storage.sync.get(null));
				await browser.storage.sync.set(chunks);

				// leftover chunks are harmless (parseSyncChunksList copes with them), so failing to remove them is not an error
				const staleKeys = existingKeys.filter(key => !Object.prototype.hasOwnProperty.call(chunks, key));
				if (staleKeys.length > 0) {
					await browser.storage.sync.remove(staleKeys).catch(error => {
						if (DEBUG) { log("Saved new chunks in Sync, but failed to remove old ones.", error); }
					});
				}
				if (DEBUG) { log("All settings and engines were saved in Sync!", chunks); }
			} catch (error) {
				if (DEBUG) { log("Uploading to Sync failed!", error); }
				alert(tr("Saving to sync failed. Your previously synced data was not changed. Check that you are under the 100KB size limit and that your browser's sync is available."));
			} finally {
				page.saveSettingsToSyncButton.disabled = false;
			}
		};

		// buttons with confirmation

		page.resetSearchEnginesButton.onclick = _ =>
		{
			if (confirm(tr("Really reset search engines to the default ones?")))
			{
				const defaultEngines = JSON.parse(JSON.stringify(defaultSettings.searchEngines));
				settings.searchEngines = defaultEngines;
				updateUIWithSettings();
				saveSettings({ searchEngines: settings.searchEngines });
			}
		};

		page.resetSettingsButton.onclick = _ =>
		{
			if (confirm(tr("Really reset all settings to their default values?")))
			{
				const searchEngines = settings.searchEngines;	// stash engines
				settings = JSON.parse(JSON.stringify(defaultSettings));	// copy default settings
				settings.searchEngines = searchEngines;	// restore engines
				updateUIWithSettings();
				saveSettings(settings);
			}
		};

		page.loadSettingsFromSyncButton.onclick = _ =>
		{
			const syncProvider = tr(BrowserCompat.isChrome ? "browser sync" : "Firefox Sync");
			if (confirm(tr("Really load all settings from {provider}?").replace("{provider}", syncProvider)))
			{
				browser.storage.sync.get().then(chunks => {
					if (DEBUG) { log(chunks); }

					// join all chunks of data we uploaded to sync in a list
					const chunksList = [];
					let p;
					for (let i = 0; (p = chunks["p"+i]) !== undefined; i++) {
						chunksList.push(p);
					}

					// parse the chunks into an actual object
					const parsedSettings = parseSyncChunksList(chunksList);

					// finally try importing the read settings
					if (parsedSettings !== null) {
						importSettings(parsedSettings);
					}
				}, getErrorHandler("Error getting settings from sync."));
			}
		};

		// finish and set elements based on settings, if they are already loaded

		hasPageLoaded = true;

		if (settings !== undefined) {
			updateUIWithSettings();
		}

		// make page content visible, but only after a minimum of time, so that the UI adjusts beforehand
		setTimeout(() => {
			document.body.style.display = "inherit";
		}, 0);
	}

	function parseSyncChunksList(chunksList: string[])
	{
		// NOTE: due to an old SSS bug (now fixed), there can be chunks in Sync that are not actually part of the last "Save to Sync".
		// (For example if the last save uploaded only chunks p0 and p1, but Sync already had chunks p0, p1 AND p2 in there.)
		// Due to this, parsing the concatenated chunks would result in JSON errors, so if they happen we try removing the last chunks
		// one by one until parsing works.
		// The origin of the bug was fixed by removing the leftover chunks after setting new data (we used to clear all Sync storage first,
		// but that wiped the previous data if the upload failed). If removing them fails, this fallback still handles the leftovers.
		let settingsStr: string = "";
		let parsedSettings = null;

		while (chunksList.length > 0)
		{
			// compact the list into a large string and try parsing it
			settingsStr = chunksList.join("");

			try {
				parsedSettings = JSON.parse(settingsStr);
				break;	// break from loop if successful
			} catch {
				if (DEBUG) { log("error parsing settings from sync: " + settingsStr); }
				if (DEBUG) { log("trying again with one chunk fewer"); }
				chunksList.pop();
			}
		}

		if (DEBUG) { log("settings from sync, as string: " + settingsStr); }

		return parsedSettings;
	}

	function onSettingsAcquired(_settings)
	{
		settings = _settings;

		if (hasPageLoaded) {
			updateUIWithSettings();
		}
	}

	function onSettingsChanged()
	{
		if (!isFocused) {
			isPendingSettings = true;
		}
	}

	function updateUIWithSettings()
	{
		if (DEBUG) { log("updateUIWithSettings", settings); }

		// load UI values from settings

		for (const item of page.inputs) {
			loadSettingValueIntoElement(item);
		}

		// calculate storage size (helpful for Firefox Sync)

		calculateAndShowSettingsSize();

		// update engines

		if (settings.searchEngines !== undefined)
		{
			// delete existing engine HTML elements for engines
			const engineParent = page.engines;
			while (engineParent.firstChild) {
				engineParent.removeChild(engineParent.firstChild);
			}

			let currentlyExpandedEngineOptions = null;

			// add all engines
			for (let i = 0; i < settings.searchEngines.length; i++)
			{
				const engine = settings.searchEngines[i];

				const tableRow = buildSearchEngineTableRow();

				const engineRow = buildSearchEngineRow(engine, i);
				tableRow.appendChild(engineRow);
				const optionsRow = buildSearchEngineOptionsTableRow(engine, i);
				tableRow.appendChild(optionsRow);

				// expand engine options when clicking somewhere in the engine (and guarantee there's only one expanded at any time)
				tableRow.onclick = ev => {
					if (currentlyExpandedEngineOptions !== null && currentlyExpandedEngineOptions !== optionsRow) {
						currentlyExpandedEngineOptions.style.display = "none";
						currentlyExpandedEngineOptions.parentElement.classList.remove("expanded");
					}
					optionsRow.style.display = "flex";
					tableRow.classList.add("expanded");
					currentlyExpandedEngineOptions = optionsRow;
					ev.stopPropagation();
				};

				page.engines.appendChild(tableRow);
			}

			// set an event to close any expanded engine options when clicking outisde a section
			document.onclick = ev => {
				if (currentlyExpandedEngineOptions !== null) {
					// hide if neither itself or any parent is a table row
					if ((ev.target as Element).closest(".engine-table-row") === null) {
						currentlyExpandedEngineOptions.style.display = "none";
						currentlyExpandedEngineOptions.parentElement.classList.remove("expanded");
					}
				}
			};

			// setup draggable elements to be able to sort engines
			Sortable.create(page.engines, {
				handle: ".engine-dragger",
				onStart: ev => {
					if (DEBUG) { log("start drag", ev.oldIndex); }
				},
				onUpdate: ev => {
					var item = ev.item; // the current dragged HTMLElement
					if (DEBUG) { log("onUpdate", item); }
				},
				onEnd: ev => {
					if (DEBUG) { log("onEnd", settings); }
					settings.searchEngines.splice(ev.newIndex, 0, settings.searchEngines.splice(ev.oldIndex, 1)[0]);
					saveSettings({ searchEngines: settings.searchEngines });
					updateUIWithSettings();
				},
			});
		}

		buildImageSearchEnginesUI();
		buildMultiSearchEnginesUI();

		// set dark/light mode

		page.toggleDarkMode.setDarkModeState(settings.useDarkModeInOptionsPage);
	}

	const LAST_SECTION_STORAGE_KEY = "sss-options-last-section";

	function setupSectionNavigation()
	{
		const sections = Array.from(document.querySelectorAll(".section")) as HTMLElement[];
		const navItems = Array.from(document.querySelectorAll(".nav-item")) as HTMLAnchorElement[];

		const sectionIdFromHash = () => location.hash.length > 1 ? "section_" + location.hash.slice(1) : null;

		const showSection = (sectionId: string | null) => {
			const section = sections.find(s => s.id === sectionId) ?? sections[0];

			for (const s of sections) {
				s.classList.toggle("active", s === section);
			}
			for (const item of navItems) {
				const isCurrent = item.dataset.section === section.id;
				item.classList.toggle("active", isCurrent);
				if (isCurrent) {
					item.setAttribute("aria-current", "page");
					// keeps the item visible when the nav is a horizontally scrolling row (narrow windows)
					item.scrollIntoView({ block: "nearest", inline: "nearest" });
				} else {
					item.removeAttribute("aria-current");
				}
			}

			// remember the last visited section for the next time the page is opened without a hash
			try { localStorage.setItem(LAST_SECTION_STORAGE_KEY, section.id); } catch { }
		};

		// switch right away on click; the hashchange that follows keeps back/forward and deep links working
		for (const item of navItems) {
			item.addEventListener("click", () => showSection(item.dataset.section));
		}

		window.addEventListener("hashchange", () => {
			showSection(sectionIdFromHash());
			window.scrollTo({ top: 0 });
		});

		let initialSectionId = sectionIdFromHash();
		if (initialSectionId === null) {
			try { initialSectionId = localStorage.getItem(LAST_SECTION_STORAGE_KEY); } catch { }
		}
		showSection(initialSectionId);
	}

	function saveElementValueToSettings(item: HTMLFormElement, didElementValueChange: boolean = false): boolean
	{
		const name = item.name;
		if (!(name in settings)) return false;

		// different fields have different ways to get their value
		let value;
		if (item.type === "checkbox") {
			value = item.checked;
		} else if (item.type === "number") {
			value = parseFloat(item.value);
		} else {
			value = item.value;
		}

		if (name === "aiApiKey" && typeof AIAPI !== "undefined") {
			const definition = AIAPI.getProviderDefinition(settings.aiProvider);
			if (definition.kind === "free") value = "";
		}

		// register the change and update dependent UI
		settings[name] = value;
		if (didElementValueChange) {
			updateSetting(name, value);
		}

		if ((name === "aiApiKey" || name === "aiModel" || name === "aiBaseUrl") && typeof AIAPI !== "undefined") {
			const profiles = syncActiveAiProfile();
			saveSettings({ [name]: value, aiProviderProfiles: profiles });
		} else {
			saveSettings({ [name]: value });
		}

		return true;
	}

	function loadSettingValueIntoElement(item: HTMLFormElement): boolean
	{
		const name = item.name;

		// all settings are saved with the same name as the input elements in the page
		if (!(name in settings)) return false;

		const value = settings[name];

		// each kind of input element has a different value to set
		if (item.type === "checkbox") {
			item.checked = value;
		} else {
			item.value = value;
		}

		updateSetting(name, value);

		return true;
	}

	function getAiProfiles(): { [providerId: string]: SSS.AiProviderProfile }
	{
		if (!settings.aiProviderProfiles || typeof settings.aiProviderProfiles !== "object" || Array.isArray(settings.aiProviderProfiles)) {
			settings.aiProviderProfiles = {};
		}
		return settings.aiProviderProfiles;
	}

	function syncActiveAiProfile(): { [providerId: string]: SSS.AiProviderProfile }
	{
		if (typeof AIAPI === "undefined") return getAiProfiles();
		const profiles = getAiProfiles();
		const providerId = AIAPI.normalizeProviderId(settings.aiProvider);
		const definition = AIAPI.getProviderDefinition(providerId);
		profiles[providerId] = {
			apiKey: definition.kind === "free" ? "" : (settings.aiApiKey || ""),
			model: settings.aiModel || "",
			baseUrl: settings.aiBaseUrl || ""
		};
		settings.aiProviderProfiles = profiles;
		return profiles;
	}

	function switchAiProvider(rawProvider: string): void
	{
		if (typeof AIAPI === "undefined") return;
		const profiles = getAiProfiles();
		const oldId = AIAPI.normalizeProviderId(settings.aiProvider);
		const oldDefinition = AIAPI.getProviderDefinition(oldId);
		profiles[oldId] = {
			apiKey: oldDefinition.kind === "free" ? "" : (settings.aiApiKey || ""),
			model: settings.aiModel || "",
			baseUrl: settings.aiBaseUrl || ""
		};

		const newId = AIAPI.normalizeProviderId(rawProvider);
		const newDefinition = AIAPI.getProviderDefinition(newId);
		const nextProfile = profiles[newId] && typeof profiles[newId] === "object"
			? profiles[newId] : { apiKey: "", model: "", baseUrl: "" };
		settings.aiProvider = newId;
		settings.aiApiKey = newDefinition.kind === "free" ? "" : (nextProfile.apiKey || "");
		settings.aiModel = nextProfile.model || "";
		settings.aiBaseUrl = nextProfile.baseUrl || "";
		profiles[newId] = { apiKey: settings.aiApiKey, model: settings.aiModel, baseUrl: settings.aiBaseUrl };
		settings.aiProviderProfiles = profiles;

		if (page.aiProvider) page.aiProvider.value = newId;
		if (page.aiApiKey) page.aiApiKey.value = settings.aiApiKey;
		if (page.aiModel) page.aiModel.value = settings.aiModel;
		if (page.aiBaseUrl) page.aiBaseUrl.value = settings.aiBaseUrl;
		updateSetting("aiProvider", newId);
		updateAiEndpointPreview();
		saveSettings({
			aiProvider: settings.aiProvider,
			aiApiKey: settings.aiApiKey,
			aiModel: settings.aiModel,
			aiBaseUrl: settings.aiBaseUrl,
			aiProviderProfiles: profiles
		});
	}

	function updateAiEndpointPreview(baseUrlOverride?: string): void
	{
		if (!page.aiEndpointPreview || typeof AIAPI === "undefined") return;
		const providerId = AIAPI.normalizeProviderId(settings.aiProvider);
		const definition = AIAPI.getProviderDefinition(providerId);
		const baseUrl = baseUrlOverride !== undefined ? baseUrlOverride : (settings.aiBaseUrl || "");
		let endpoint = "";
		try {
			endpoint = AIAPI.getEffectiveEndpoint(providerId, baseUrl);
		} catch (error) {
			page.aiEndpointPreview.textContent = tr("Invalid Base URL:") + " " + (error && error.message ? error.message : String(error));
			return;
		}
		if (!endpoint) {
			page.aiEndpointPreview.textContent = tr("Request target:") + " " + tr("(not set — enter a Base URL for this provider)");
			return;
		}
		let origin = endpoint;
		try {
			const parsed = new URL(endpoint);
			origin = parsed.origin + parsed.pathname;
		} catch (error) { /* keep raw endpoint */ }
		let text = tr("Request target:") + " " + origin;
		if (definition.kind === "free") {
			text += " · " + tr("Free providers never receive your saved API key.");
		} else if ((settings.aiApiKey || "").trim() || definition.requiresKey) {
			text += " · " + tr("Your API key will be sent only to this host.");
		}
		page.aiEndpointPreview.textContent = text;
	}

	function updateSetting(name: string, value: any)
	{
		switch (name)
		{
			// update color pickers from their hexadecimal text
			case "popupBackgroundColor":
				updatePickerColor(page.popupBackgroundColorPicker, value);
				break;
			case "popupHighlightColor":
				updatePickerColor(page.popupHighlightColorPicker, value);
				break;
			case "popupBorderColor":
				updatePickerColor(page.popupBorderColorPicker, value);
				break;
			case "popupInputColor":
				updatePickerColor(page.popupInputColorPicker, value);
				break;
			case "longPressMultiSearchEnabled":
				updateHtmlElementSetting(page.longPressDurationSeconds, value === true);
				updateHtmlElementSetting(page.multiSearchEngines, value === true);
				break;
			// some options only appear if some other option has a certain value
			case "popupOpenBehaviour":
				updateHtmlElementSetting(page.popupDelay, value === SSS.PopupOpenBehaviour.Auto);
				updateHtmlElementSetting(page.minSelectedCharacters, value === SSS.PopupOpenBehaviour.Auto);
				updateHtmlElementSetting(page.maxSelectedCharacters, value === SSS.PopupOpenBehaviour.Auto);
				updateHtmlElementSetting(page.middleMouseSelectionClickMargin, value === SSS.PopupOpenBehaviour.MiddleMouse);;
				break;
			case "showSelectionTextField":
				updateHtmlElementSetting(page.selectionTextFieldLocation, value === true);
				break;
			case "useSingleRow":
				updateHtmlElementSetting(page.nPopupIconsPerRow, value === false);
				updateHtmlElementSetting(page.iconAlignmentInGrid, value === false);
				break;
			case "useCustomPopupCSS":
				updateHtmlElementSetting(page.customPopupCSS, value === true);
				break;
			case "popupAnimationEasing":
				updateHtmlElementSetting(page.popupAnimationCustomEasing, value === SSS.PopupAnimationEasing.Custom);
				break;
			case "translatePanelProvider":
				updateHtmlElementSetting(page.translatePanelApiKey, value === "deepl");
				break;
			case "aiProvider":
				if (typeof AIAPI !== "undefined") {
					const definition = AIAPI.getProviderDefinition(value);
					const translate = (text: string) => typeof I18n !== "undefined" ? I18n.t(text) : text;
					updateHtmlElementSetting(page.aiApiKey, definition.requiresKey || definition.kind === "custom");
					if (page.aiModel) page.aiModel.placeholder = definition.defaultModel || translate("Model name");
					if (page.aiBaseUrl) {
						page.aiBaseUrl.placeholder = definition.endpoint
							? translate("Leave empty for the provider default") + " · " + definition.endpoint
							: "https://host/v1";
					}
					if (page.aiProviderNote) page.aiProviderNote.textContent = translate(definition.note || "");
					if (page.aiApiKey) page.aiApiKey.placeholder = translate(definition.requiresKey ? "Paste your API key" : "Optional API key");
					updateAiEndpointPreview();
				}
				break;
			case "aiBaseUrl":
				updateAiEndpointPreview(value);
				break;
			case "aiApiKey":
				updateAiEndpointPreview();
				break;
			case "popupVisualStyle":
				updateHtmlElementSetting(page.popupBlurAmount, value !== "m3");
				break;
			case "useDarkModeInOptionsPage":
				if (page.useDarkModeInOptionsPage) page.useDarkModeInOptionsPage.checked = value === true;
				if (page.toggleDarkMode && page.toggleDarkMode.setDarkModeState) page.toggleDarkMode.setDarkModeState(value === true);
				break;
		}

		function updateHtmlElementSetting(element: HTMLElement, enabled: boolean)
		{
			const setting = element.closest(".setting");
			if (enabled) {
				setting.classList.remove("hidden");
			} else {
				setting.classList.add("hidden");
			}
		}
	}

	// estimates size of settings in bytes and shows warning messages if this is a problem when using Firefox Sync
	function calculateAndShowSettingsSize()
	{
		const storageSize = runActionOnDietSettings(settings, settings => JSON.stringify(settings).length * 2, true);	// times 2 because each char is 2 bytes
		const maxRecommendedStorageSize = 100 * 1024;

		for (const elem of document.querySelectorAll(".warn-when-over-storage-limit")) {
			(elem as HTMLElement).style.color = storageSize > maxRecommendedStorageSize ? "red" : "";
		}

		document.querySelector("#storage-size").textContent = getSizeWithUnit(storageSize);
	}

	// creates a row for the engines table
	function buildSearchEngineTableRow()
	{
		const parent = document.createElement("div");
		parent.className = "engine-table-row";
		return parent;
	}

	// creates a search engine for the engines table (each in a different row)
	function buildSearchEngineRow(engine, i)
	{
		const engineRow = document.createElement("div");
		engineRow.className = "engine-itself";

		// dragger element

		const dragger = createElement_EngineDragger();
		engineRow.appendChild(dragger);

		// "is enabled" element

		const isEnabledCheckboxParent = document.createElement("div");
		isEnabledCheckboxParent.className = "engine-is-enabled";

		const isEnabledCheckbox = document.createElement("input");
		isEnabledCheckbox.type = "checkbox";
		isEnabledCheckbox.checked = engine.isEnabled;
		isEnabledCheckbox.autocomplete = "off";
		isEnabledCheckbox.title = "Show in popup";
		isEnabledCheckbox.onchange = _ => {
			setEnabledInPopup(engine, i, isEnabledCheckbox.checked);
		};
		isEnabledCheckboxParent.appendChild(isEnabledCheckbox);

		engineRow.appendChild(isEnabledCheckboxParent);

		// "is enabled in context menu" element

		const isEnabledInContextMenuCheckboxParent = document.createElement("div");
		isEnabledInContextMenuCheckboxParent.className = "engine-is-enabled-in-context-menu";

		const isEnabledInContextMenuCheckbox = document.createElement("input");
		isEnabledInContextMenuCheckbox.type = "checkbox";
		isEnabledInContextMenuCheckbox.checked = engine.isEnabledInContextMenu;
		isEnabledInContextMenuCheckbox.autocomplete = "off";
		isEnabledInContextMenuCheckbox.title = "Show in context menu";
		isEnabledInContextMenuCheckbox.onchange = _ => {
			setEnabledInContextMenu(engine, i, isEnabledInContextMenuCheckbox.checked);
		};
		isEnabledInContextMenuCheckboxParent.appendChild(isEnabledInContextMenuCheckbox);

		engineRow.appendChild(isEnabledInContextMenuCheckboxParent);

		// icon

		const engineIcon = document.createElement("div");
		engineIcon.className = "engine-icon-img";
		const iconImg = document.createElement("img");
		engineIcon.appendChild(iconImg);
		setupEngineIconImg(engine, iconImg);

		engineRow.appendChild(engineIcon);

		if (engine.type === SSS.SearchEngineType.SSS)
		{
			// create columns for this row, most disabled because special SSS icons can't be edited

			const sssIcon = sssIcons[engine.id];

			// name

			engineRow.appendChild(createElement_UneditableEngineName(sssIcon.name));

			// description

			const engineDescription = document.createElement("div");
			engineDescription.className = "engine-uneditable engine-uneditable-description";
			engineDescription.textContent = sssIcon.description;
			engineRow.appendChild(engineDescription);

			if (engine.id === "separator") {
				engineRow.appendChild(createElement_EngineShortcutFieldDiv());
				engineRow.appendChild(createElement_DeleteButton(i));
			} else {
				engineRow.appendChild(createElement_EngineShortcutField(engine));
				engineRow.appendChild(createElement_DeleteButtonDiv());
			}
		}
		else
		{
			// create columns for "normal" icons

			if (engine.type === SSS.SearchEngineType.BrowserSearchApi) {
				// browser-imported engines can't have their names modified
				engineRow.appendChild(createElement_UneditableEngineName(engine.name));
			} else {
				engineRow.appendChild(createElement_EngineName(engine));
			}

			// This object keeps references to a few variables so that when the user changes the search URL
			// we can update the icon URL (if it was using the default URL), and when the icon URL is cleared
			// it can use the search URL to generate a new icon URL.
			// Only the anonymous callbacks inside the following functions will use values inside this object.
			const references = {};

			if (engine.type === SSS.SearchEngineType.BrowserSearchApi)
			{
				const engineDescription = document.createElement("div");
				engineDescription.className = "engine-uneditable engine-description-small";
				engineDescription.textContent = BrowserCompat.supportsBrowserSearch
					? "[Browser] Engine imported from the browser."
					: "[Unsupported in Chrome] Firefox browser-managed engine. Preserved for export; use a URL engine instead.";
				engineRow.appendChild(engineDescription);
			}
			else if (engine.type === SSS.SearchEngineType.Group)
			{
				// create columns for groups
				const engineDescription = document.createElement("div");
				engineDescription.title = "Click to edit this group";
				engineDescription.className = "engine-uneditable engine-description-small group-engine-description";
				engineDescription.textContent = getGroupEngineDescription(engine);
				engineDescription.onclick = _ => showGroupPopup(engine);
				engineRow.appendChild(engineDescription);
			}
			else
			{
				engineRow.appendChild(createElement_EngineSearchLink(engine, references));
			}

			engineRow.appendChild(createElement_EngineIconLink(engine, iconImg, references));
			engineRow.appendChild(createElement_EngineShortcutField(engine));
			engineRow.appendChild(createElement_DeleteButton(i));
		}

		return engineRow;
	}

	function getGroupEngineDescription(groupEngine: SSS.SearchEngine_Group): string
	{
		// Create a comma-separated string containing the names of the engines.
		return groupEngine.enginesUniqueIds
			.map(engineId => {
				const engine = settings.searchEngines.find(eng => eng.uniqueId === engineId);
				return engine.type === SSS.SearchEngineType.SSS
					? sssIcons[(engine as SSS.SearchEngine_SSS).id].name
					: (engine as SSS.SearchEngine_NonSSS).name;
			})
			.join(", ");
	}

	function createElement_EngineDragger(): HTMLDivElement
	{
		const dragger = document.createElement("div");
		dragger.className = "engine-dragger";
		dragger.textContent = "☰";
		return dragger;
	}

	function setupEngineIconImg(engine: SSS.SearchEngine, iconImg: HTMLImageElement)
	{
		let iconImgSource;

		if (engine.type === SSS.SearchEngineType.SSS) {
			// special SSS icons have data that never changes, so just get it from constants
			const sssIcon = sssIcons[(engine as SSS.SearchEngine_SSS).id];
			iconImgSource = browser.runtime.getURL(sssIcon.iconPath);
		} else {
			iconImgSource = (engine as SSS.SearchEngine_NonSSS).iconUrl;
		}

		// Sets the icon for a search engine.
		if (!iconImgSource) {
			iconImg.removeAttribute("src");
			return;
		}
		// "data:" links are data, URLs are cached as data too.
		if (iconImgSource.startsWith("data:") || iconImgSource.startsWith("moz-extension:") || iconImgSource.startsWith("chrome-extension:")) {
			iconImg.src = iconImgSource;
		} else if (settings.searchEnginesCache[iconImgSource] === undefined && iconImgSource) {
			iconImg.src = iconImgSource;
			getDataUriFromImgUrl(iconImgSource, base64Img => {
				iconImg.src = base64Img;
				settings.searchEnginesCache[iconImgSource] = base64Img;
				// console.log("\"" + iconImgSource + "\": \"" + base64Img + "\",");
				saveSettings({ searchEnginesCache: settings.searchEnginesCache });
			});
		} else {
			if (settings.searchEnginesCache[iconImgSource]) iconImg.src = settings.searchEnginesCache[iconImgSource];
		}
	}

	// creates and adds a row with options for a certain search engine to the engines table
	function buildSearchEngineOptionsTableRow(engine: SSS.SearchEngine, i: number)
	{
		const engineOptions = document.createElement("div");
		engineOptions.className = "engine-options";

		if (engine.type === SSS.SearchEngineType.SSS && (engine as SSS.SearchEngine_SSS).id === "copyToClipboard")
		{
			const copyEngine = engine as SSS.SearchEngine_SSS_Copy;

			const isPlainTextCheckboxParent = createCheckbox(
				"Copy as plain-text",
				`copy-as-plain-text`,
				copyEngine.isPlainText,
				isOn => {
					copyEngine.isPlainText = isOn;
					saveSettings({ searchEngines: settings.searchEngines });
				}
			);

			engineOptions.appendChild(isPlainTextCheckboxParent);
		}

		if (engine.type === SSS.SearchEngineType.Custom)
		{
			const customEngine = engine as SSS.SearchEngine_Custom;

			const textEncodingDropdownParent = createDropdown(
				"Text encoding",
				`encoding-dropdown-${i}`,
				encodings,
				customEngine.encoding,
				value => {
					if (value !== null) {
						customEngine.encoding = value;
					} else {
						delete customEngine.encoding;
					}
					saveSettings({ searchEngines: settings.searchEngines });
				}
			);
			textEncodingDropdownParent.title = "If this is a search engine for non-latin alphabets, like Cyrillic, Chinese, Japanese, etc, it might use a different text encoding. You can change it here.";
			engineOptions.appendChild(textEncodingDropdownParent);

			const discardOnOpenCheckboxParent = createCheckbox(
				"Discard on open (Advanced)",
				`discard-on-open-${i}`,
				customEngine.discardOnOpen,
				isOn => {
					customEngine.discardOnOpen = isOn;
					saveSettings({ searchEngines: settings.searchEngines });
				}
			);
			discardOnOpenCheckboxParent.title = "Opens the search but discards the resulting page. Useful if this is a \"non-http\" search engine that opens outside the browser, because that would generate an empty tab/page.";
			engineOptions.appendChild(discardOnOpenCheckboxParent);
		}

		if (!engineOptions.hasChildNodes())
		{
			const noExtraOptionsLabel = document.createElement("label");
			noExtraOptionsLabel.textContent = "No extra options.";
			noExtraOptionsLabel.className = "engine-options-empty";
			engineOptions.appendChild(noExtraOptionsLabel);
		}

		return engineOptions;
	}

	function createCheckbox(labelText: string, elementId: string, checked: boolean, onChange: { (isOn: boolean): void; })
	{
		const parent = document.createElement("div");

		const checkbox = document.createElement("input");
		checkbox.type = "checkbox";
		checkbox.id = elementId;
		checkbox.checked = checked;
		checkbox.autocomplete = "off";
		checkbox.onchange = _ => onChange(checkbox.checked);
		parent.appendChild(checkbox);

		const label = document.createElement("label");
		label.htmlFor = checkbox.id;
		label.textContent = " " + labelText;	// space adds padding between checkbox and label

		parent.appendChild(label);

		return parent;
	}

	function createDropdown(labelText: string, elementId: string, encodingGroups: EncodingGroup[], currentValue: string, onChange: { (value: string): void; })
	{
		const parent = document.createElement("div");

		const dropdown = document.createElement("select");
		dropdown.style.maxWidth = "250px";
		dropdown.style.marginLeft = "10px";

		for (let i = 0; i < encodingGroups.length; i++)
		{
			const encodingGroup = encodingGroups[i];
			var optionGroup = document.createElement("optgroup");
			optionGroup.label = encodingGroup.name;
			dropdown.appendChild(optionGroup);

			for (let j = 0; j < encodingGroup.encodings.length; j++)
			{
				const value = encodingGroup.encodings[j];
				var option = document.createElement("option");
				option.text = value[0];
				option.value = value[1];
				optionGroup.appendChild(option)
			}
		}

		dropdown.id = elementId;
		if (currentValue) {
			dropdown.value = currentValue;
		}
		dropdown.onchange = _ => onChange(dropdown.value);

		const label = document.createElement("label");
		label.textContent = " " + labelText;	// space adds padding between checkbox and label

		parent.appendChild(label);
		parent.appendChild(dropdown);

		return parent;
	}

	function setEnabledInPopup(engine: SSS.SearchEngine, i: number, value: boolean)
	{
		const engineRow = page.engines.children[i];

		const checkbox = engineRow.querySelector(".engine-is-enabled input");
		checkbox.checked = value;

		engine.isEnabled = value;
		saveSettings({ searchEngines: settings.searchEngines });
	}

	function setEnabledInContextMenu(engine: SSS.SearchEngine, i: number, value: boolean)
	{
		const engineRow = page.engines.children[i];

		const checkbox = engineRow.querySelector(".engine-is-enabled-in-context-menu input");
		checkbox.checked = value;

		engine.isEnabledInContextMenu = value;
		saveSettings({ searchEngines: settings.searchEngines });
	}

	// sets the uneditable name for a search engine in the engines table
	function createElement_UneditableEngineName(name: string)
	{
		const engineName = document.createElement("div");
		engineName.className = "engine-uneditable engine-uneditable-name";
		engineName.textContent = name;
		return engineName;
	}

	// sets the name field for a search engine in the engines table
	function createElement_EngineName(engine)
	{
		const parent = document.createElement("div");
		parent.className = "engine-name";

		const nameInput = document.createElement("input");
		nameInput.type = "text";
		nameInput.value = engine.name;
		nameInput.onchange = _ => {
			engine.name = nameInput.value;

			// make sure groups containing this engine get the updated engine name in their descriptions

			const groupEngines = settings.searchEngines.filter(engine => engine.type === SSS.SearchEngineType.Group);
			const groupEngineDescriptions = document.querySelectorAll(".group-engine-description");

			for (let i = 0; i < groupEngines.length; i++) {
				groupEngineDescriptions[i].textContent = getGroupEngineDescription(groupEngines[i] as SSS.SearchEngine_Group);
			}

			saveSettings({ searchEngines: settings.searchEngines });
			calculateAndShowSettingsSize();
		};

		parent.appendChild(nameInput);
		return parent;
	}

	// sets the search URL field for a search engine in the engines table
	function createElement_EngineSearchLink(engine, references)
	{
		const parent = document.createElement("div");
		parent.className = "engine-search-link";

		const searchLinkInput = document.createElement("input");
		searchLinkInput.type = "text";
		searchLinkInput.value = engine.searchUrl;

		let previousSearchLinkInputValue = engine.searchUrl;	// keeps the previous value when it changes

		searchLinkInput.onchange = _ => {
			// trim search url and prepend "http://" if it doesn't begin with a protocol
			let url = searchLinkInput.value.trim();
			if (url.length > 0 && !url.match(/^[0-9a-zA-Z\-+]+:(\/\/)?/)) {
				url = "http://" + url;
			}

			if (previousSearchLinkInputValue !== url) {
				// if we're using the default icon source for the previous search url, update it
				if (engine.iconUrl.length == 0 || engine.iconUrl === getIconUrlFromSearchUrl(previousSearchLinkInputValue)) {
					const iconUrl = getIconUrlFromSearchUrl(url);
					references.iconLinkInput.value = iconUrl;	// doesn't trigger oninput or onchange
					setIconUrlInput(engine, references.iconLinkInput, references.icon);
				}
				previousSearchLinkInputValue = url;
			}

			// if trimming and checks changed the url, set it on the input element
			if (searchLinkInput.value !== url) {
				searchLinkInput.value = url;
			}

			engine.searchUrl = url;
			saveSettings({ searchEngines: settings.searchEngines });
			calculateAndShowSettingsSize();
		};

		parent.appendChild(searchLinkInput);
		references.searchLinkInput = searchLinkInput;	// save reference in element
		return parent;
	}

	// sets the icon URL field for a search engine in the engines table
	function createElement_EngineIconLink(engine, icon, references)
	{
		const parent = document.createElement("div");
		parent.className = "engine-icon-link";

		const iconLinkInput = document.createElement("input");
		iconLinkInput.type = "text";
		iconLinkInput.value = engine.iconUrl;

		iconLinkInput.oninput = _ => {
			setIconUrlInput(engine, iconLinkInput, icon);
		};

		iconLinkInput.onchange = _ => {
			if (iconLinkInput.value.length == 0 && references.searchLinkInput !== undefined) {
				iconLinkInput.value = getIconUrlFromSearchUrl(references.searchLinkInput.value);
				setIconUrlInput(engine, iconLinkInput, icon);
			}
			trimSearchEnginesCache(settings);
			saveSettings({ searchEngines: settings.searchEngines, searchEnginesCache: settings.searchEnginesCache });
			calculateAndShowSettingsSize();
		};

		// save the reference to the icon and input field in the search input's parent, as we'll need them to update the default favicon
		references.icon = icon;
		references.iconLinkInput = iconLinkInput;

		parent.appendChild(iconLinkInput);
		return parent;
	}

	// sets the engine icon from the icon url present in the iconLinkInput input field
	function setIconUrlInput(engine, iconLinkInput, icon)
	{
		engine.iconUrl = iconLinkInput.value.trim();
		const cached = settings.searchEnginesCache[engine.iconUrl];
		icon.src = cached || engine.iconUrl;
		// if not a data link already, try downloading the image and cache it as one
		if (engine.iconUrl && !cached && !engine.iconUrl.startsWith("data:")) {
			getDataUriFromImgUrl(engine.iconUrl, base64Img => {
				icon.src = base64Img;
				settings.searchEnginesCache[engine.iconUrl] = base64Img;
			});
		}
	}

	function createElement_EngineShortcutField(engine)
	{
		const parent = createElement_EngineShortcutFieldDiv();

		const shortcutField = document.createElement("input");
		shortcutField.type = "text";
		shortcutField.title = "Type one character for a single-key shortcut (for example G), or the same character twice for a double-tap shortcut (for example GG). Shortcuts work when the popup is visible, or anywhere when 'Allow search engine shortcuts without popup' is enabled."

		// If this engine already has a shortcut, populate the field with its value.
		if (engine.shortcut) {
			shortcutField.value = engine.shortcut;
		}

		// Disable modifiers when setting shortcuts
		shortcutField.onkeydown = (e) => {
			if (e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) e.preventDefault();
		};

		// Setting the shortcut
		shortcutField.oninput = (e) => {
			let newValue = shortcutField.value.toUpperCase();

			// A shortcut is either one character ("G") or the same character twice ("GG").
			if (newValue.length > 1) {
				const lastTwo = newValue.slice(-2);
				if (lastTwo.length === 2 && lastTwo[0] === lastTwo[1]) {
					newValue = lastTwo;
				} else {
					newValue = newValue.slice(-1);	// gets the last inserted char
				}
				shortcutField.value = newValue;
			}

			// Only check for duplicate when the user types a new value.
			// Otherwise, this would be called when pressing backspace.
			const normalizedExisting = (engine.shortcut || "").toUpperCase();
			if (newValue.length > 0 && newValue !== normalizedExisting)
			{
				const engineWithShortcut = settings.searchEngines.find(e => (e.shortcut || "").toUpperCase() === newValue);
				if (engineWithShortcut && engineWithShortcut !== engine)
				{
					const engineName = engineWithShortcut.type === SSS.SearchEngineType.SSS
						? sssIcons[(engineWithShortcut as SSS.SearchEngine_SSS).id].name
						: (engineWithShortcut as SSS.SearchEngine_NonSSS).name;

					const override = confirm(tr('This shortcut is already assigned to "{name}"! Override?').replace("{name}", engineName));

					if (override) {
						engine.shortcut = newValue;

						// Overwriting implies emptying the shortcut value of the engine to which it was assigned earlier.
						// This way each engine has an unique shortcut.
						engineWithShortcut.shortcut = undefined;
						updateUIWithSettings();
					} else {
						// If the user decides not to override (cancel), nothing is set.
						shortcutField.value = engine.shortcut || "";
						return;
					}
				}
			}

			engine.shortcut = newValue;
			saveSettings({ searchEngines: settings.searchEngines });
		};

		parent.appendChild(shortcutField);
		return parent;
	}

	function createElement_EngineShortcutFieldDiv()
	{
		const parent = document.createElement("div");
		parent.className = "engine-shortcut";
		return parent;
	}

	// Material Icons "close" (Apache 2.0)
	const DELETE_ICON_PATH = "M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z";

	function createIconSvg(pathData: string): SVGSVGElement
	{
		const svgNamespace = "http://www.w3.org/2000/svg";
		const svg = document.createElementNS(svgNamespace, "svg");
		svg.setAttribute("viewBox", "0 0 24 24");
		svg.setAttribute("aria-hidden", "true");
		const path = document.createElementNS(svgNamespace, "path");
		path.setAttribute("d", pathData);
		svg.appendChild(path);
		return svg;
	}

	// sets the delete button for a search engine in the engines table
	function createElement_DeleteButton(i: number): HTMLDivElement
	{
		const parent = createElement_DeleteButtonDiv();

		const deleteButton = document.createElement("button");
		deleteButton.type = "button";
		deleteButton.className = "engine-delete-button";
		deleteButton.title = "Delete";
		deleteButton.setAttribute("aria-label", "Delete");
		deleteButton.appendChild(createIconSvg(DELETE_ICON_PATH));
		deleteButton.onclick = _ => {
			// Deleting an engine that belongs to one or more groups must also remove it from the groups, so we ask the user for confirmation.
			const engineToDelete = settings.searchEngines[i];
			const groupsContainingEngine = settings.searchEngines.filter(
				engine => engine.type === SSS.SearchEngineType.Group && (engine as SSS.SearchEngine_Group).enginesUniqueIds.indexOf(engineToDelete.uniqueId) > -1
			) as SSS.SearchEngine_Group[];

			if (groupsContainingEngine.length > 0)
			{
				// Create a formatted list with the names of the groups
				const groupNames = groupsContainingEngine.map(group => `\u2022 ${group.name}`).join("\n");

				if (confirm(tr("This engine will also be removed from the following group(s): \n\n{groups}\n\nAre you sure?").replace("{groups}", groupNames))) {
					for (const group of groupsContainingEngine) {
						group.enginesUniqueIds.splice(group.enginesUniqueIds.indexOf(engineToDelete.uniqueId), 1);
					}
				} else {
					return;
				}
			}

			settings.searchEngines.splice(i, 1); // remove element at i
			trimSearchEnginesCache(settings);
			saveSettings({ searchEngines: settings.searchEngines, searchEnginesCache: settings.searchEnginesCache });
			updateUIWithSettings();
		};

		parent.appendChild(deleteButton);
		return parent;
	}

	function createElement_DeleteButtonDiv(): HTMLDivElement
	{
		const parent = document.createElement("div");
		parent.className = "engine-delete";
		return parent;
	}

	// removes all non-existent engines from the icon cache
	function trimSearchEnginesCache(settings)
	{
		const newCache = {};

		for (const engine of settings.searchEngines)
		{
			if (!engine.iconUrl || engine.iconUrl.startsWith("data:")) {
				continue;
			}

			const cachedIcon = settings.searchEnginesCache[engine.iconUrl];
			if (cachedIcon) {
				newCache[engine.iconUrl] = cachedIcon;
			}
		}

		settings.searchEnginesCache = newCache;
	}

	// removes from settings any objects that are easily re-calculatable (ex.: caches) and, unless
	// explicitly requested, strips secrets from exports/sync before running the action and restoring them
	function runActionOnDietSettings(settings, onCleaned, includeSecrets: boolean = false)
	{
		const cache = settings.searchEnginesCache;
		const aiApiKey = settings.aiApiKey;
		const translatePanelApiKey = settings.translatePanelApiKey;
		const originalProfiles = settings.aiProviderProfiles;
		let sanitizedProfiles = null;
		delete settings.searchEnginesCache;
		if (!includeSecrets) {
			settings.aiApiKey = "";
			settings.translatePanelApiKey = "";
			if (originalProfiles && typeof originalProfiles === "object" && !Array.isArray(originalProfiles)) {
				sanitizedProfiles = {};
				for (const providerId of Object.keys(originalProfiles)) {
					const profile = originalProfiles[providerId];
					if (!profile || typeof profile !== "object") continue;
					sanitizedProfiles[providerId] = {
						apiKey: "",
						model: typeof profile.model === "string" ? profile.model : "",
						baseUrl: typeof profile.baseUrl === "string" ? profile.baseUrl : ""
					};
				}
				settings.aiProviderProfiles = sanitizedProfiles;
			}
		}
		try {
			return onCleaned(settings);
		} finally {
			settings.searchEnginesCache = cache;
			settings.aiApiKey = aiApiKey;
			settings.translatePanelApiKey = translatePanelApiKey;
			settings.aiProviderProfiles = originalProfiles;
		}
	}

	// applies a set of settings to the options page (reloads everything as if getting the user settings for the first time)
	function importSettings(importedSettings)
	{
		if (importedSettings.searchEngines === undefined) {
			if (DEBUG) { log("imported settings are empty!", importedSettings); }
			return;
		}

		importedSettings.searchEnginesCache = {};

		// run compatibility updates in case this is a backup made in an old version of SSS
		browser.runtime.sendMessage({ type: "runBackwardsCompatibilityUpdates", settings: importedSettings }).then(
			(_settings) => {
				settings = _settings;

				if (DEBUG) { log("imported settings!", settings); }
				saveSettings(settings);
				updateUIWithSettings();
			},
			getErrorHandler("Error sending runBackwardsCompatibilityUpdates message from settings.")
		);
	}

	function updateColorText(text, value)
	{
		value = value.toUpperCase();

		if (text.value !== value) {
			text.value = value;
			saveSettings({ [text.name]: value });
		}
	}

	function updatePickerColor(picker, value)
	{
		// when selecting a color using the picker, disregard alpha (last two chars)
		value = value.substring(0, 7);

		if (picker.value !== value) {
			picker.value = value;
		}
	}

	// gets a much more readable string for a size in bytes (ex.: 25690112 bytes is "24.5MB")
	function getSizeWithUnit(size: number)
	{
		let unit = 0;
		while (size >= 1024 && unit <= 2) {
			size /= 1024;
			unit++;
		}

		size = Math.round(size);

		if (unit == 0) return size + "B";
		if (unit == 1) return size + "KB";
		if (unit == 2) return size + "MB";
		return size + "GB";
	}

	function buildImageSearchEnginesUI()
	{
		const container = page.imageSearchEngines;
		if (!container) return;
		while (container.firstChild) container.removeChild(container.firstChild);

		const engines: SSS.ImageSearchEngine[] = Array.isArray(settings.imageSearchEngines) ? settings.imageSearchEngines : [];
		for (const engine of engines) {
			const row = document.createElement("div");
			row.className = "image-search-engine-row";

			const dragger = document.createElement("div");
			dragger.className = "engine-dragger";
			dragger.textContent = "☰";
			row.appendChild(dragger);

			const icon = document.createElement("img");
			icon.src = browser.runtime.getURL(engine.iconPath || "res/image-search-icons/tineye.svg");
			icon.alt = "";
			row.appendChild(icon);

			const label = document.createElement("label");
			const checkbox = document.createElement("input");
			checkbox.type = "checkbox";
			checkbox.checked = engine.isEnabled !== false;
			checkbox.addEventListener("change", () => {
				engine.isEnabled = checkbox.checked;
				saveSettings({ imageSearchEngines: settings.imageSearchEngines });
			});
			const name = document.createElement("span");
			name.textContent = typeof I18n !== "undefined" ? I18n.t(engine.name) : engine.name;
			label.appendChild(checkbox);
			label.appendChild(name);
			row.appendChild(label);

			const url = document.createElement("span");
			url.className = "image-search-engine-url";
			url.textContent = engine.searchUrl;
			url.title = engine.searchUrl;
			row.appendChild(url);

			container.appendChild(row);
		}
	}

	function buildMultiSearchEnginesUI()
	{
		const container = page.multiSearchEngines;
		if (!container) return;
		while (container.firstChild) container.removeChild(container.firstChild);

		const engines = (Array.isArray(settings.searchEngines) ? settings.searchEngines : []).filter(engine =>
			engine && engine.isEnabled
			&& (engine.type === SSS.SearchEngineType.Custom || engine.type === SSS.SearchEngineType.BrowserSearchApi)
			&& (typeof BrowserCompat === "undefined" || BrowserCompat.supportsEngine(engine)));
		const selectedIds: string[] | null = Array.isArray(settings.multiSearchEngineIds) ? settings.multiSearchEngineIds : null;
		if (engines.length === 0) {
			const empty = document.createElement("span");
			empty.className = "multi-search-engines-empty";
			empty.textContent = typeof I18n !== "undefined" ? I18n.t("No enabled search engines") : "No enabled search engines";
			container.appendChild(empty);
			return;
		}
		const enabledIds = engines.map(engine => engine.uniqueId);
		for (const engine of engines) {
			const option = document.createElement("label");
			option.className = "multi-search-engine-option";
			const checkbox = document.createElement("input");
			checkbox.type = "checkbox";
			checkbox.checked = selectedIds === null || selectedIds.indexOf(engine.uniqueId) >= 0;
			checkbox.addEventListener("change", () => {
				let ids: string[] = Array.isArray(settings.multiSearchEngineIds) ? settings.multiSearchEngineIds.slice() : enabledIds.slice();
				if (checkbox.checked) {
					if (ids.indexOf(engine.uniqueId) < 0) ids.push(engine.uniqueId);
				} else {
					ids = ids.filter(id => id !== engine.uniqueId);
				}
				settings.multiSearchEngineIds = ids;
				saveSettings({ multiSearchEngineIds: ids });
			});
			const name = document.createElement("span");
			name.textContent = (engine as SSS.SearchEngine_NonSSS).name;
			option.appendChild(checkbox);
			option.appendChild(name);
			container.appendChild(option);
		}
	}

	// Coalesces rapid edits into one storage write, waits for the result, and shows a top M3 snackbar.
	let pendingSettingsBatch: any = {};
	let pendingSaveWaiters: Array<(ok: boolean) => void> = [];
	let saveDebounceTimer: any = null;
	let saveChain: Promise<void> = Promise.resolve();
	let saveToastElement: HTMLElement = null;
	let saveToastTimer: any = null;
	const SAVE_DEBOUNCE_MS = 120;

	function ensureSaveToast(): HTMLElement
	{
		if (!saveToastElement) {
			saveToastElement = document.createElement("div");
			saveToastElement.id = "save-toast";
			saveToastElement.className = "save-toast";
			saveToastElement.setAttribute("role", "status");
			saveToastElement.setAttribute("aria-live", "polite");
			document.body.appendChild(saveToastElement);
		}
		return saveToastElement;
	}

	function showSaveToast(message: string, isError: boolean, retry?: () => void): void
	{
		const toast = ensureSaveToast();
		if (saveToastTimer !== null) {
			clearTimeout(saveToastTimer);
			saveToastTimer = null;
		}
		toast.textContent = "";
		toast.className = "save-toast visible" + (isError ? " error" : "");
		const icon = document.createElement("span");
		icon.className = "save-toast-icon";
		icon.setAttribute("aria-hidden", "true");
		icon.textContent = isError ? "!" : "✓";
		const label = document.createElement("span");
		label.textContent = message;
		toast.appendChild(icon);
		toast.appendChild(label);
		if (retry) {
			const retryButton = document.createElement("button");
			retryButton.type = "button";
			retryButton.className = "save-toast-action";
			retryButton.textContent = tr("Retry");
			retryButton.onclick = () => {
				toast.classList.remove("visible");
				retry();
			};
			toast.appendChild(retryButton);
		} else {
			saveToastTimer = window.setTimeout(() => {
				toast.classList.remove("visible");
				saveToastTimer = null;
			}, 1500);
		}
	}

	function flushPendingSettingsSave(explicitBatch?: any): void
	{
		const batch = explicitBatch || pendingSettingsBatch;
		const waiters = explicitBatch ? [] : pendingSaveWaiters;
		if (!explicitBatch) {
			pendingSettingsBatch = {};
			pendingSaveWaiters = [];
		}
		if (!batch || Object.keys(batch).length === 0) {
			for (const resolve of waiters) resolve(true);
			return;
		}
		saveChain = saveChain.catch(() => {}).then(async () => {
			try {
				await browser.storage.local.set(batch);
				for (const resolve of waiters) resolve(true);
				showSaveToast(tr("Saved!"), false);
				if (DEBUG) { log("saved!", settings); }
			} catch (error) {
				console.warn("Snapopup Search: could not save settings.", error);
				for (const resolve of waiters) resolve(false);
				showSaveToast(tr("Save failed. Check storage space or permissions."), true, () => flushPendingSettingsSave(Object.assign({}, batch)));
			}
		});
	}

	// wrapper for saving the settings to storage and logging info
	function saveSettings(obj): Promise<boolean>
	{
		if (obj && typeof obj === "object") {
			Object.assign(pendingSettingsBatch, obj);
		}
		if (obj && (Object.prototype.hasOwnProperty.call(obj, "searchEngines") || Object.prototype.hasOwnProperty.call(obj, "multiSearchEngineIds"))) {
			buildMultiSearchEnginesUI();
		}
		if (DEBUG) { log("saving...", settings); }
		return new Promise<boolean>(resolve => {
			pendingSaveWaiters.push(resolve);
			if (saveDebounceTimer !== null) clearTimeout(saveDebounceTimer);
			saveDebounceTimer = window.setTimeout(() => {
				saveDebounceTimer = null;
				flushPendingSettingsSave();
			}, SAVE_DEBOUNCE_MS);
		});
	}

	window.addEventListener("pagehide", () => {
		if (saveDebounceTimer !== null) {
			clearTimeout(saveDebounceTimer);
			saveDebounceTimer = null;
			flushPendingSettingsSave();
		}
	});

	function getIconUrlFromSearchUrl(url)
	{
		if (settings.searchEngineIconsSource === SSS.SearchEngineIconsSource.Google) {
			const original = defaultSettings.searchEngines.find(engine => engine.type === SSS.SearchEngineType.Custom
				&& (engine as SSS.SearchEngine_Custom).searchUrl === url) as SSS.SearchEngine_Custom;
			if (original) return original.iconUrl;
			return "https://www.google.com/s2/favicons?domain=" + encodeURIComponent(getDomainFromUrl(url)) + "&sz=64";
		} else {
			return "";
		}
	}

	function getDomainFromUrl(url)
	{
		if (url.indexOf("//") !== -1) {
			url = url.split("//")[1];
		}
		url = url.split("/")[0];	// url after domain
		url = url.split(":")[0];	// port
		url = url.split("?")[0];	// args
		return url;
	}
}
