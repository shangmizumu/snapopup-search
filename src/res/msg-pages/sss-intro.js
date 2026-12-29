(function () {
	var i18nApi = (typeof browser !== "undefined" && browser.i18n) || (typeof chrome !== "undefined" && chrome.i18n);
	var language = (i18nApi && typeof i18nApi.getUILanguage === "function" && i18nApi.getUILanguage()) || navigator.language || "";
	if (!/^zh/i.test(language)) return;

	document.documentElement.lang = "zh-CN";
	var localized = document.querySelectorAll("[data-i18n-zh]");
	for (var i = 0; i < localized.length; i++) {
		var element = localized[i];
		var translation = element.getAttribute("data-i18n-zh");
		if (element.tagName === "TITLE") element.textContent = translation;
		else element.innerHTML = translation;
	}
})();
