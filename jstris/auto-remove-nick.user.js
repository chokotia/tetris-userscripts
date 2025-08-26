// ==UserScript==
// @name         Jstris: auto-remove nick from localStorage
// @namespace    http://tampermonkey.net/
// @version      1.0
// @description  ローカルストレージ上のnickキーを削除することにより、非ログイン時のユーザ名が毎回変わるようにする。
// @match        https://jstris.jezevec10.com/*
// @exclude      https://jstris.jezevec10.com/replay/*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=jezevec10.com
// @grant        none
// ==/UserScript==

(function() {
    'use strict';
    localStorage.removeItem('nick');
})();
