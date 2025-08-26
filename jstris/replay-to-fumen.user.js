// ==UserScript==
// @name         Jstris: replay to fumen-url
// @namespace    http://tampermonkey.net/
// @version      1.0
// @description  jstrisのリプレイをテトリス譜面へ変換（デフォルト最大ページ数：100）
// @match        https://jstris.jezevec10.com/replay*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=askplays.com
// @require      https://cdn.jsdelivr.net/gh/chokotia/tetris-fumen-browser/dist/tetris-fumen.min.js
// @grant        none
// ==/UserScript==

(function() {
    'use strict';

    // ========================
    // 設定とユーティリティ
    // ========================
    const CONFIG = {
        BOARD_WIDTH: 10,
        BOARD_HEIGHT: 20,
        FUMEN_BASE_URL: 'https://knewjade.github.io/fumen-for-mobile/#?d=',
        DEFAULT_MAX_PAGES: 100
    };

    const ROTATIONS = ['spawn', 'right', 'reverse', 'left'];

    const TETROMINO_SHAPES = {
        I: {
            spawn: [[-1, 0], [0, 0], [1, 0], [2, 0]],
            right: [[0, -1], [0, 0], [0, 1], [0, 2]],
            reverse: [[-2, 0], [-1, 0], [0, 0], [1, 0]],
            left: [[0, -2], [0, -1], [0, 0], [0, 1]]
        },
        O: {
            spawn: [[0, -1], [1, -1], [0, 0], [1, 0]],
            right: [[0, -1], [1, -1], [0, 0], [1, 0]],
            reverse: [[0, -1], [1, -1], [0, 0], [1, 0]],
            left: [[0, -1], [1, -1], [0, 0], [1, 0]]
        },
        T: {
            spawn: [[0, -1], [-1, 0], [0, 0], [1, 0]],
            right: [[0, -1], [0, 0], [1, 0], [0, 1]],
            reverse: [[-1, 0], [0, 0], [1, 0], [0, 1]],
            left: [[0, -1], [-1, 0], [0, 0], [0, 1]]
        },
        S: {
            spawn: [[-1, 0], [0, 0], [0, -1], [1, -1]],
            right: [[0, -1], [0, 0], [1, 0], [1, 1]],
            reverse: [[-1, 1], [0, 1], [0, 0], [1, 0]],
            left: [[-1, -1], [-1, 0], [0, 0], [0, 1]]
        },
        Z: {
            spawn: [[-1, -1], [0, -1], [0, 0], [1, 0]],
            right: [[1, -1], [0, 0], [1, 0], [0, 1]],
            reverse: [[-1, 0], [0, 0], [0, 1], [1, 1]],
            left: [[0, -1], [-1, 0], [0, 0], [-1, 1]]
        },
        J: {
            spawn: [[-1, -1], [-1, 0], [0, 0], [1, 0]],
            right: [[0, -1], [1, -1], [0, 0], [0, 1]],
            reverse: [[-1, 0], [0, 0], [1, 0], [1, 1]],
            left: [[0, -1], [0, 0], [-1, 1], [0, 1]]
        },
        L: {
            spawn: [[1, -1], [-1, 0], [0, 0], [1, 0]],
            right: [[0, -1], [0, 0], [0, 1], [1, 1]],
            reverse: [[-1, 0], [0, 0], [1, 0], [-1, 1]],
            left: [[-1, -1], [0, -1], [0, 0], [0, 1]]
        }
    };

    const ReplayConverter = {
        /**
     * リプレイデータ文字列を盤面履歴に変換
     */
        convertToHistory(repData) {
            let r = this.loadReplay(repData);
            const jstrisHistory = this.iterateReplayFrames(r);
            const fumenHistory = this.convertJstrisToFumen(jstrisHistory);
            return fumenHistory;
        },

        loadReplay(repData) {
            // リプレイ用インスタンスを作成
            let n = new View({
                hold: "holdCanvas",
                bg: "bgLayer",
                main: "myCanvas",
                queue: "queueCanvas",
                statTable: "statTable",
                si: "sprintInfo",
                lrem: "lrem"
            });
            let r = new Replayer(n);
            // リプレイ読み込み
            try {
                // LZStringで復号
                let replayString = LZString.decompressFromEncodedURIComponent(repData);
                if (replayString === null) {
                    throw new Error("Replay decode failed");
                }
                // JSONとして読み込み
                r.r = JSON.parse(replayString);
                // もし文字列だった場合は再度デコード
                if (typeof r.r === "string") {
                    r.r = JSON.parse(
                        LZString.decompressFromEncodedURIComponent(r.r)
                    );
                }
            } catch (err) {
                alert("Invalid replay file. Aborting");
                return false;
            }
            // リプレイ初期化
            r.initReplay();
            r.initSetOnce();
            r.restart();
            return r;
        },

        iterateReplayFrames(r) {
            // リプレイデータの各フレームを分析
            const history = [];

            // 最初のactionの前の要素をpush
            if (r.actions.length > 0) {
                history.push({
                    frame: 0,
                    boardString: r.matrix.flat().join(''),
                    currentMino: r.activeBlock.id,
                    holdMino: r.blockInHold?.id ?? null,
                    queue: r.queue.map(item => item.id),
                });
            }

            for (let ptr = 0; ptr < r.actions.length; ptr++) {
                r.processAction(r.actions[ptr]);
                history.push({
                    frame: (ptr+1),
                    boardString: r.matrix.flat().join(''),
                    currentMino: r.activeBlock.id,
                    holdMino: r.blockInHold?.id ?? null,
                    queue: r.queue.map(item => item.id),
                });
            }

            return history;
        },

        convertJstrisToFumen(data) {
            // jstris → fumen 変換マップ
            const boardMap = ['_', 'Z', 'L', 'O', 'S', 'I', 'J', 'T', 'X'];
            const minoMap = ['I', 'O', 'T', 'L', 'J', 'S', 'Z'];
            return data.map(frame => ({
                frame: frame.frame,
                boardString: frame.boardString.split('').map(c => boardMap[+c]).join(''),
                currentMino: frame.currentMino ? minoMap[frame.currentMino] : null,
                holdMino: frame.holdMino ? minoMap[frame.holdMino] : null,
                queue: frame.queue.map(q => minoMap[q])
            }));
        }
    };

    // ========================
    // ボード操作モジュール
    // ========================
    const BoardUtils = {
        /**
         * 文字列を2D配列に変換
         */
        stringToArray(boardString) {
            const board = [];
            for (let y = 0; y < CONFIG.BOARD_HEIGHT; y++) {
                const row = [];
                for (let x = 0; x < CONFIG.BOARD_WIDTH; x++) {
                    const index = y * CONFIG.BOARD_WIDTH + x;
                    row.push(boardString[index]);
                }
                board.push(row);
            }
            return board;
        },

        /**
         * 2D配列を文字列に変換
         */
        arrayToString(boardArray) {
            return boardArray.flat().join('');
        }
    };

    // ========================
    // 盤面フィルターモジュール
    // ========================
    const BoardFilter = {
        /**
         * 空とガベージのみかチェック
         */
        isEmptyAndGarbageOnly(boardString) {
            return /^[_X]*$/.test(boardString);
        },

        /**
         * ボード変化のみをフィルタリング
         */
        filterSignificantChanges(history) {
            const result = [];

            for (let i = 0; i < history.length - 1; i++) {
                const current = history[i];
                const next = history[i + 1];

                const currentIsEmptyAndGarbage = this.isEmptyAndGarbageOnly(current.boardString);
                const nextIsEmptyAndGarbage = this.isEmptyAndGarbageOnly(next.boardString);
                const bothAreEmptyAndGarbage = currentIsEmptyAndGarbage && nextIsEmptyAndGarbage;

                // ボードが変わり、かつ両方が空・ガベージのみでない場合のみ保持
                if (current.boardString !== next.boardString && !bothAreEmptyAndGarbage) {
                    result.push(current);
                }
            }

            // 最後のフレームを追加
            if (history.length > 0) {
                const lastFrame = history[history.length - 1];
                if (result.length === 0 || result[result.length - 1] !== lastFrame) {
                    result.push(lastFrame);
                }
            }

            return result;
        }
    };

    // ========================
    // テトリミノ配置モジュール
    // ========================
    const TetrominoPlacement = {
        /**
     * 指定位置にテトリミノを配置可能かチェック
     */
        canPlace(board, mino, rotation, centerX, centerY) {
            const shape = TETROMINO_SHAPES[mino][rotation];

            // 1. 基本的な境界チェックと衝突チェック
            for (const [dx, dy] of shape) {
                const x = centerX + dx;
                const y = centerY + dy;

                // 境界チェック
                if (x < 0 || x >= CONFIG.BOARD_WIDTH || y < 0 || y >= CONFIG.BOARD_HEIGHT) {
                    return false;
                }

                // 衝突チェック
                if (board[y][x] !== '_') {
                    return false;
                }
            }

            // 2. 重力サポートチェック：少なくとも1つのブロックが下にサポートを持つ必要がある
            let hasSupport = false;

            for (const [dx, dy] of shape) {
                const x = centerX + dx;
                const y = centerY + dy;

                // 最下段（y === CONFIG.BOARD_HEIGHT - 1）の場合はサポートあり
                if (y === CONFIG.BOARD_HEIGHT - 1) {
                    hasSupport = true;
                    break;
                }

                // 下のセルにブロックがある場合はサポートあり
                if (y + 1 < CONFIG.BOARD_HEIGHT && board[y + 1][x] !== '_') {
                    hasSupport = true;
                    break;
                }
            }

            return hasSupport;
        },

        /**
     * テトリミノを配置
     */
        place(board, mino, rotation, centerX, centerY) {
            const newBoard = board.map(row => [...row]);
            const shape = TETROMINO_SHAPES[mino][rotation];

            for (const [dx, dy] of shape) {
                const x = centerX + dx;
                const y = centerY + dy;
                if (x >= 0 && x < CONFIG.BOARD_WIDTH && y >= 0 && y < CONFIG.BOARD_HEIGHT) {
                    newBoard[y][x] = mino;
                }
            }
            return newBoard;
        },

        /**
     * ライン消去実行
     */
        clearLines(board) {
            const newBoard = [];
            let linesCleared = 0;

            for (let y = 0; y < CONFIG.BOARD_HEIGHT; y++) {
                const row = board[y];
                const isFullLine = row.every(cell => cell !== '_');

                if (!isFullLine) {
                    newBoard.push([...row]);
                } else {
                    linesCleared++;
                }
            }

            // 消去された行数分、上に空行を追加
            while (newBoard.length < CONFIG.BOARD_HEIGHT) {
                newBoard.unshift(new Array(CONFIG.BOARD_WIDTH).fill('_'));
            }

            return { board: newBoard, linesCleared };
        },

        /**
     * 全ての可能な配置を生成
     */
        generateAllPlacements(board, mino) {
            const placements = [];

            for (let centerY = 0; centerY < CONFIG.BOARD_HEIGHT; centerY++) {
                for (let centerX = 0; centerX < CONFIG.BOARD_WIDTH; centerX++) {
                    for (const rotation of ROTATIONS) {
                        if (this.canPlace(board, mino, rotation, centerX, centerY)) {
                            const boardWithMino = this.place(board, mino, rotation, centerX, centerY);
                            const { board: finalBoard, linesCleared } = this.clearLines(boardWithMino);

                            placements.push({
                                centerX,
                                centerY,
                                rotation,
                                boardString: BoardUtils.arrayToString(finalBoard),
                                linesCleared
                            });
                        }
                    }
                }
            }

            return placements;
        }
    };

    // ========================
    // 配置検出モジュール
    // ========================
    const PlacementDetector = {
        /**
         * 実際のミノ配置を検出
         */
        detectMino(beforeBoard, afterBoard, mino) {
            const beforeBoardArray = BoardUtils.stringToArray(beforeBoard);
            const allPlacements = TetrominoPlacement.generateAllPlacements(beforeBoardArray, mino);

            for (const placement of allPlacements) {
                if (placement.boardString === afterBoard) {
                    return {
                        mino,
                        centerX: placement.centerX,
                        centerY: placement.centerY,
                        rotation: placement.rotation,
                        linesCleared: placement.linesCleared
                    };
                }
            }

            return null;
        },

        /**
         * 実際のミノ配置を検出
         */
        detect(beforeBoard, afterBoard) {
            // テトリスの7種類のミノを定義
            const minoTypes = ['I', 'J', 'L', 'T', 'O', 'S', 'Z'];

            // 各ミノを順次試して、見つかったら即座にreturn
            for (const minoType of minoTypes) {
                const result = this.detectMino(beforeBoard, afterBoard, minoType);
                if (result !== null) {
                    return result;
                }
            }

            // どのミノでもマッチしなかった場合
            return null;
        },

        /**
         * 履歴から全ての配置を解析
         */
        analyzeHistory(filteredHistory) {
            const results = [];

            for (let i = 0; i < filteredHistory.length - 1; i++) {
                const current = filteredHistory[i];
                const next = filteredHistory[i + 1];

                const placement = this.detect(
                    current.boardString,
                    next.boardString
                    //current.currentMino
                );

                results.push({
                    step: i + 1,
                    placement,
                    error: placement ? null : `placement was not found.`
                });
            }

            return results;
        }
    };

    // ========================
    // Fumen URL生成モジュール
    // ========================
    const FumenGenerator = {
        /**
         * Fumen URLを生成
         */
        generateUrl(allPagesData, placementResults) {
            try {
                const initialField = TetrisFumen.Field.create(allPagesData[0].boardString);
                const pages = [];

                // 初期ページを追加
                pages.push({
                    field: initialField,
                    comment: ''
                });

                // 各ページをチェック
                for (let i = 0; i < placementResults.length; i++) {
                    const result = placementResults[i];

                    if (result && result.placement) {
                        const placement = result.placement;
                        const coords = { x: placement.centerX, y: 19 - placement.centerY };

                        const operation = {
                            type: placement.mino,
                            rotation: placement.rotation,
                            x: coords.x,
                            y: coords.y
                        };

                        const previousField = TetrisFumen.Field.create(allPagesData[i].boardString);

                        pages.push({
                            field: previousField,
                            operation: operation,
                            //comment: `Step ${i + 1}: ${placement.mino} ${placement.rotation} (${placement.centerX}, ${placement.centerY})`
                            comment: ``
                        });
                    } else {
                        // 攻撃やsurvival等の場合
                        const pageField = TetrisFumen.Field.create(allPagesData[i + 1].boardString);
                        pages.push({
                            field: pageField,
                            comment: ``
                        });
                    }
                }

                const encoded = TetrisFumen.encoder.encode(pages);
                const url = `${CONFIG.FUMEN_BASE_URL}${encoded}`;

                return {
                    success: true,
                    url: url,
                    encoded: encoded,
                    pages: pages.length
                };

            } catch (error) {
                return {
                    success: false,
                    error: error.message
                };
            }
        }
    };

    // ========================
    // メインアプリケーション
    // ========================
    const App = {
        /**
         * リプレイを譜面URLに変換
         */
        convertReplayToFumen(replayDataStr, maxPages = CONFIG.DEFAULT_MAX_PAGES) {
            try {
                // 1. リプレイデータを履歴に変換
                const boardHistory = ReplayConverter.convertToHistory(replayDataStr);

                // 2. 重要な変化のみをフィルタリング
                const filteredHistory = BoardFilter.filterSignificantChanges(boardHistory).slice(0, maxPages);

                // 3. ミノ配置を解析
                const placementResults = PlacementDetector.analyzeHistory(filteredHistory);

                // 4. Fumen URLを生成
                const result = FumenGenerator.generateUrl(filteredHistory, placementResults);

                console.log('テトリス盤面解析完了');
                console.log('フィルタリング後のステップ数:', filteredHistory.length);

                return result;

            } catch (error) {
                console.error('変換エラー:', error);
                return {
                    success: false,
                    error: error.message
                };
            }
        },

        /**
         * サンプル実行
         */
        runSample() {
            const sampleReplayData = 'N4IgxiBcoG5QzAOngGhAZwPYDMAuARAJ0wAcBJAEygBY0BzAQwFsBTAZVwcNygEYA2AJwAmAAzxRw6rwAcw-vWYsAogDsqkASPE74AdkG0MLFhpAMANgE9e8JiDT3IqEACN0UUWnQsowtBQMHpAyXiCEngC+AVAgAEIAEmQAMgCsAB4AKqoAYiwAgizUAMIACqpkAPRkhABabADuAJYAsgDqYLwAmpkkAF4A8gDUYHrUogAaqgBKLAByacrpfQBqAOLTXam8AFY7tQMUhKkTOeoDcQKqqk3YAK4scalk03RNTGxzqak5AI4A1hM2rVvoQABaqSoDJqpfjJHYkFi-CzUfgWf4AgYNVLJOaqXBDX7wajJPpWGBDbDFIboFZ0Kx3bADfi4BKiXhtfAMWpzPSqah3QiqWosPqqGRrTJWailbBWSkARTi-wVLQScUwmASdHyDRy+AA0mQlel8sUcgqAKordBgqwJBINTCEOj4Nj5AaYMCCYo7fhxBVdaYJCyiFjTTItObTMG8Nb4NpdCi1Oi8KzKCYAKTm-zBazACQYDTiDXyqhaEwo1DigjB1DW+R2DTWKzBqSacVUXQGYLB-Hjv0wLHQxV+whyuAVa2reisutqyRyYJkTRyfS10xygi6lt4YPwrjoBLixMy-xyQzuBr0DUy1cqwjilRICuK6AaLH+xUIYAGvzo-ANMoehkG0mDTJg8AJAaQ6YMUBoWGQMhkEwJBWAwTQGmwpBkDsZCqHMMiWoImaiG0MxWDkLQtLwaiWp8mTIgMOwrH0cQUJmwhrP8XSUZgLTCOg-yuAwFDpAaqhsHQ2BsMUcQkNQTCqDsxRlCQtTKFYFhNCwBwkP8vCqL8awIvwbRgr8vwDDAmb8DIOy4PwLCCGQLRkFY6TFBMygtOgwixmwCS1CQggNESDD4BYJBDEwfauJkdwyJU3GCAw2B6DgdyiPklpgGspapAkyiWvkrivvgCSZso+SYOkbDWMkKxgA0bA7AkOQDGAyhDCsojqtMuBzJm0yiBY+CZMoJAtAqvDBm0LQ5F06Q5JUEw7jkTTpGstSZAws13Ok8ArIULTTPwWCZgkYIYsNXSVMqMgsGA6QMNMcS-C0w7iX0CroBQBqzckrgJDA6DYAGLSZga6QWMkCrpD1cRoqUMDTJUmb5EMMj4JU0wNBCCQsJaTCCFpYLJG0lp3OgfTlC0QwtNQLA7GCgwJCscRdMo2QQZmpTbCmbTwJm6BdKcfQsEwbTFNQZATPATR3GsCr5IVqj-CwAwrPwJATDsTADGwtRdP6-yYMILAWPwvyuBYvyVMUogkq4qjpG0hBkKkFD4LGAzYCCAwJP8qR+0w3Z3FYeiUjA1AwHMFiCPkyQyF0r4JPk1CYMkcTpJaCTK5gGlxOOCS-GQFhxFYlrwandx0Jk3FzHQYCpPk+CYAapRglVcRhlhYJxGwlxMHEwIxsXbAGiC0zq+nygUPkFDCP8CR3LcH7FE0mAKhtmBrKUTxkHEFjpJ1SMNgpLCEKO6BxLfAxsXoLT4LgmBjnQei-Mody03EcQtIFKwXRCCZjoL5ViJBkhsDBIIMAlxbzgyGAaJ4-BSiEAsJeTIegFTcHyJUMWtZ+bFBgP8fAQxbx6FEA0A0-x3q-kzOkZQvwcjFEtBQMgslVCZgYJgCwI5-gWANLgdymBMhdFUIbTA-AyD4GRn0KqpErCqGrtMNgC0lITDkmCFC5EGAMByNTeAlp4BUjki0be-wdhQLYJmVIlpfiqAYMzDuTQrDoDYM5TMEpfjpCsBMUomAKDkWEMUBIFAWiCCGKoeAqCLJKx2KkNgmQLCWiGFYf4s5sB9F+DAFgMC9CZEECQPUBp8j-DzirSo+RlBgDAJaUQYIYAOktJgMEnkwTKANOgMAMArBNEqAqOYAwyDCAVJkQg-izaVCApkNg0wZAcQaJaPQ+B6lBJ3h0tovBMzYC2jkIKYASAnzaDAOIdSKB6GmNQQ0YIwBtAmNQiqJA5gAl4AwNi3SWC8AaK4EgBjcClGKOkQQcQViyGwEWOY4l4CCGSCfIYFAkaTHQHQSox0EXYEEKIBUpI4hPRyNQBoLplCdUtAwMEFALD5zKSUHYqgDRDEwHcLobBBD-CGWAGJDk6AKkONtXcYI2hDByHQagwhaiOImCQEgQTUgUpYAS2o8BCC-BYHcOYQxagJHsnQC2+AujUEpfrIm1Adr-FUA8HY1ADQ7CsIQEwuBqCEGmL8XAdxih6FqK4KwjRGRrCCNgCwfQmAJDYKkQQrgwTCGwBMVw1AhigNSGsbAqgwB3B2KIPQbQEjpFqKUGeghKjHFSNgeApYGhgBaCWGQ+R9RkFqJXYo+RMy1DIP+NgQwJgtCWfAfImRhAJFKNQHIyhMCiC1JkBoKxMiXC6AaFY1AVjYHyG0bNPC4gwEFUMYoFAky8DoKoYsPKWANi6DuTaAwu6ZgVBMCwtQOh0ANF0fIvwFTDiaL8Kw0x0AHEfHoJgOQYBamUDkGQDBK5xEyMkf4MghgJD6DKEqLyEjwC6PgFgxQlYLsgSQOIQw-09FEE+R9lRMDVMzA0OgvxVL5EhjNc0BplBdAYZZQsygmjoCsGAR9vxnqZj6AaMEcxiiQUzJkZmpRXALzIMobiEZMzJCqvwZRq5UJrGU2AJoKxhBkEdKoOgqlRyYEtFYHYTQ1hsBIKkARTAJY8fyHQEgmQDRMG4RhQgBphxvxkL8QgVgDRWAU3kwUHaSDeM8vga96A7hglEGlFpFBbPwAND7aK5L+B6FKHcTMQxqA7FJtgfgBogOoqaBMSoLQ6DBjiDIBUBpLRvSKugbm6Q4jYEyAkS0Co6C+OSPkGhYBOMwiojWmQQFEjfv+tMYCOVcDTEtF0CwMa2gWByNgS0whLpdHZTAdIXQ4j5CaGAYo8NUjTAQjkNoRZaiVASJgXAax+T8CaegHwwh0jwg3RQAYuMWjJBzaIQgCRVR1T6H1TI0xBATANMvCYLAEalHyPwMA2BON3D0FuPO-A0ZsXyNgFo20Gi1B2MoeAojnoujIPmHYGFMiPoGPYzTqRyxMEwLwVIPs6ClDaNMYotRJgWHEzkaY2wJhghWOGBgMhbA8UOE0esySbuZjqMIXATRXBMGmMIQqQo6DSwSKkWOvwdgDGKFckgKxVBS1+MbEE65WBNBNisX4JA2gDDuLUPQyQjyVANDIVIMgcj-AaHBg0AfeC-EmPq2ogh0i8CZoG1IV86CPXwOzyoLMhgDEKWNmTcQyAFnyLqNgygC+ZDBC6h0VoUWrI9AXmQcRLRrDiDGdhdANurMCRMJoVscitpyIQYuNaKAKirPkCYvA6dvvwFvfROw32WmUJmf42FCgWDBAaNo+RCD5EaDkPQyDcCZjYGTyhygGhdHBinvqog6CEHdEE3c6RSgUBgcIfAhL27f3tHoOgINiEtCZAyD8ATB6D5ClADptxkD5B1zFBWBxCuDKC4imi0RgFdBQoeQJBwxNC4BVxFarIwCAFkDwBzA-TwDPx9KlB9DTD4BzCiAtA+p6Aj5zB0jpATB9AUA7B3BMA9ZgAcGXiYDKB7gqS4jUCog7BZo2iZhWANCqASxghhRNDwC-B6BrC4ADCED4D4A-zYD4AtBgBzCaTKClDoFzANDYiuD4AkAEi8BxB6CWhSiWiVDGKCB6CEB6BzAKj5qXBgCb50DUHzwtD1JxAEwWCHbfIAC8ERIAkQQAA';
            return this.convertReplayToFumen(sampleReplayData);
        },

        /**
         * DOM要素から実行
         */
        runFromInput() {
            const repId = 0; // とりあえずプレイヤー1側を固定の入力とする
            const replayData = document.getElementById("rep" + repId)?.value;
            if (!replayData) {
                console.error('No replay data found');
                return { success: false, error: 'No replay data' };
            }

            return this.convertReplayToFumen(replayData);
        }
    };

    // ========================
    // エントリーポイント
    // ========================
    function main() {
        console.log('=== Tetris Replay to Fumen Converter ===');

        // サンプルデータで実行
        //const result = App.runSample();

        // 実際の入力からも実行可能にする
        const result = App.runFromInput();

        if (result.success) {
            console.log('Generated URL:', result.url);
            console.log('Generated pages:', result.pages);
            window.open(result.url, '_blank');
        } else {
            console.error('Error:', result.error);
        }
        return result;
    }

    // 実行
    // =====================
    // 🔘 UIボタンを追加
    // =====================
    function createButton() {
        const btn = document.createElement('button');
        btn.textContent = '🧩 Export Fumen';
        btn.style.position = 'fixed';
        btn.style.bottom = '20px';
        btn.style.right = '20px';
        btn.style.zIndex = 9999;
        btn.style.padding = '10px';
        btn.style.backgroundColor = '#4CAF50';
        btn.style.color = 'white';
        btn.style.border = 'none';
        btn.style.borderRadius = '5px';
        btn.style.cursor = 'pointer';
        btn.style.fontSize = '14px';

        document.body.appendChild(btn);
        btn.addEventListener('click', main);
    }
    createButton();

})();
