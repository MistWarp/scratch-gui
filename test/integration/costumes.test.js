import path from 'path';
import SeleniumHelper from '../helpers/selenium-helper';
import editorUri from '../helpers/editor-uri';

const {
    clickContextMenuItem,
    clickText,
    clickXpath,
    findByText,
    findByXpath,
    getDriver,
    getLogs,
    loadUri,
    rightClickText,
    scope
} = new SeleniumHelper();

// The costumes library is slow to load. Increase the timeout for these tests.
jest.setTimeout(60_000);

const uri = editorUri;

let driver;

const waitForFormat = format => driver.wait(() => driver.executeScript(`
    const target = window.vm.editingTarget;
    return target.getCostumes()[target.currentCostume].dataFormat === arguments[0];
`, format), 10000);

const convertTo = async name => {
    await clickXpath(`//button[@aria-pressed="false" and text()="${name}"]`);
    await waitForFormat(name === 'Vector' ? 'svg' : 'png');
};

const paintNewCostume = async () => {
    const el = await findByXpath('//button[@aria-label="Choose a Costume"]');
    await driver.actions().mouseMove(el)
        .perform();
    await driver.sleep(500); // Wait for thermometer menu to come up
    await clickXpath('//button[@aria-label="Paint"]');
    await findByText('costume2', scope.costumesTab);
};

describe('Working with costumes', () => {
    beforeAll(() => {
        driver = getDriver();
    });

    afterAll(async () => {
        await driver.quit();
    });

    test('a blocked SVG frame still opens editable shapes and can recover on the next import', async () => {
        await loadUri(uri);
        await driver.wait(() => driver.executeScript(`
            return Boolean(window.vm?.editingTarget?.getCostumes()[0]?.asset);
        `), 10000);
        const source = '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40">' +
            '<defs><style>  </style></defs>' +
            '<a><path d="M0 0H40V40H0Z" fill="#e02610"/></a>' +
            '<path d="M40 0H80V40H40Z" style="fill:#219a49"/></svg>';
        await driver.executeScript(`
            window.vm.updateSvg(0, arguments[0], 40, 20);
            const proto = HTMLIFrameElement.prototype;
            const original = Object.getOwnPropertyDescriptor(proto, 'contentDocument');
            Object.defineProperty(proto, 'contentDocument', {
                configurable: true,
                get () {
                    if (!this.classList.contains('tw-paper-sandbox')) return original.get.call(this);
                    Object.defineProperty(proto, 'contentDocument', original);
                    return null;
                }
            });
        `, source);
        await clickText('Costumes');
        await driver.wait(() => driver.executeScript(`
            const paper = window.paper;
            if (!paper?.project?.activeLayer) return false;
            const paths = paper.project.activeLayer.getItems({class: paper.Path});
            const colors = paths.map(path => path.fillColor?.toCSS(true));
            return colors.includes('#e02610') && colors.includes('#219a49');
        `), 10000);
        const result = await driver.executeScript(`
            const paper = window.paper;
            const readFill = () => paper.project.importSVG(
                '<svg xmlns="http://www.w3.org/2000/svg"><style>.a{fill:#2187ef}</style>' +
                '<path class="a" d="M1 1V5H5Z"/></svg>', {insert: false}
            ).getItems({class: paper.Path})[0].fillColor.toCSS(true);
            const before = readFill();
            document.querySelector('iframe.tw-paper-sandbox').remove();
            return [before, readFill(), window.vm.getCostume(0)];
        `);
        expect(result).toEqual(['#2187ef', '#2187ef', source]);
    });

    test('opening Backdrops from Scripts cannot undo across from a sprite', async () => {
        await loadUri(uri);
        await clickText('Costumes');
        await driver.wait(() => driver.executeScript(`
            return window.ReduxStore.getState().scratchPaint?.undo.pointer === 0;
        `), 10000);
        await clickText('Scripts');
        await clickXpath('//span[text()="Stage"]');
        const original = await driver.executeScript('return window.vm.getCostume(0);');
        await clickText('Backdrops');
        await driver.wait(() => driver.executeScript(`
            const target = window.vm.editingTarget;
            const undo = window.ReduxStore.getState().scratchPaint.undo;
            return undo.imageId === target.id + target.getCostumes()[0].skinId && undo.pointer === 0;
        `), 10000);
        await driver.executeScript(`
            document.body.dispatchEvent(new KeyboardEvent('keydown', {key: 'z', ctrlKey: true, bubbles: true}));
        `);
        expect(await driver.executeScript('return window.vm.getCostume(0);')).toBe(original);
    });

    test('Adding a costume through the library', async () => {
        await loadUri(uri);
        await driver.sleep(500);
        await clickText('Costumes');
        await clickXpath('//button[@aria-label="Choose a Costume"]');
        const el = await findByXpath("//input[@placeholder='Search']");
        await el.sendKeys('abb');
        await clickText('Abby-a'); // Should close the modal, then click the costumes in the selector
        await findByXpath("//input[@value='Abby-a']"); // Should show editor for new costume
        const logs = await getLogs();
        await expect(logs).toEqual([]);
    });

    test('Adding a costume by surprise button', async () => {
        await loadUri(uri);
        await clickText('Costumes');
        const el = await findByXpath('//button[@aria-label="Choose a Costume"]');
        await driver.actions().mouseMove(el)
            .perform();
        await driver.sleep(500); // Wait for thermometer menu to come up
        await clickXpath('//button[@aria-label="Surprise"]');
        const logs = await getLogs();
        await expect(logs).toEqual([]);
    });

    test('Adding a costume by paint button', async () => {
        await loadUri(uri);
        await clickText('Costumes');
        const el = await findByXpath('//button[@aria-label="Choose a Costume"]');
        await driver.actions().mouseMove(el)
            .perform();
        await driver.sleep(500); // Wait for thermometer menu to come up
        await clickXpath('//button[@aria-label="Paint"]');
        const logs = await getLogs();
        await expect(logs).toEqual([]);
    });

    test('Duplicating a costume', async () => {
        await loadUri(uri);
        await clickText('Costumes');

        await rightClickText('costume1', scope.costumesTab);
        await clickContextMenuItem('duplicate');
        await new Promise(resolve => setTimeout(resolve, 1000)); // Wait for duplication to finish

        // Make sure the duplicated costume is named correctly.
        await clickText('costume2', scope.costumesTab);

        const logs = await getLogs();
        await expect(logs).toEqual([]);
    });

    test('Converting bitmap/vector in paint editor', async () => {
        await loadUri(uri);
        await clickText('Costumes');

        // The default sprite has one costume, so paint a second one first.
        await paintNewCostume();

        // Convert the first costume to bitmap.
        await clickText('costume1', scope.costumesTab);
        await convertTo('Bitmap');

        // Make sure mode switches back to vector for vector costume.
        await clickText('costume2', scope.costumesTab);
        await convertTo('Bitmap');

        // Make sure bitmap is saved by switching back and converting to vector.
        await clickText('Sounds');
        await clickText('Costumes');
        await convertTo('Vector');
        await clickText('costume1', scope.costumesTab);
        await convertTo('Vector');

        const logs = await getLogs();
        await expect(logs).toEqual([]);
    });

    test('Undo/redo in the paint editor', async () => {
        await loadUri(uri);
        await clickText('Costumes');
        await clickText('costume1', scope.costumesTab);
        await convertTo('Bitmap');
        await clickXpath('//button[@aria-label="Undo" and not(@disabled)]');
        await waitForFormat('svg');
        await convertTo('Bitmap');
        await clickXpath('//button[@aria-label="Undo" and not(@disabled)]');
        await waitForFormat('svg');
        await clickText('Scripts');
        await clickText('Costumes');
        await clickXpath('//button[@aria-label="Redo" and not(@disabled)]');
        await waitForFormat('png');
        await convertTo('Vector');
        const logs = await getLogs();
        await expect(logs).toEqual([]);
    });

    test('Adding an svg from file', async () => {
        await loadUri(uri);
        await clickText('Costumes');
        const el = await findByXpath('//button[@aria-label="Choose a Costume"]');
        await driver.actions().mouseMove(el)
            .perform();
        await driver.sleep(500); // Wait for thermometer menu to come up
        const input = await findByXpath('//input[@type="file"]');
        await input.sendKeys(path.resolve(__dirname, '../fixtures/100-100.svg'));
        await clickText('100-100', scope.costumesTab); // Name from filename
        await clickText('100 x 100', scope.costumesTab); // Size is right
        const logs = await getLogs();
        await expect(logs).toEqual([]);
    });

    test('Adding a png from file (gh-3582)', async () => {
        await loadUri(uri);
        await clickText('Costumes');
        const el = await findByXpath('//button[@aria-label="Choose a Costume"]');
        await driver.actions().mouseMove(el)
            .perform();
        await driver.sleep(500); // Wait for thermometer menu to come up
        const input = await findByXpath('//input[@type="file"]');
        await input.sendKeys(path.resolve(__dirname, '../fixtures/gh-3582-png.png'));
        await clickText('gh-3582-png', scope.costumesTab);
        const logs = await getLogs();
        await expect(logs).toEqual([]);
    });

    test('Adding a bmp from file', async () => {
        await loadUri(uri);
        await clickText('Costumes');
        const el = await findByXpath('//button[@aria-label="Choose a Costume"]');
        await driver.actions().mouseMove(el)
            .perform();
        await driver.sleep(500); // Wait for thermometer menu to come up
        const input = await findByXpath('//input[@type="file"]');
        await input.sendKeys(path.resolve(__dirname, '../fixtures/bmpfile.bmp'));
        await clickText('bmpfile', scope.costumesTab);
        const logs = await getLogs();
        await expect(logs).toEqual([]);
    });

    test('Adding several costumes with a gif', async () => {
        await loadUri(uri);
        await clickText('Costumes');
        const el = await findByXpath('//button[@aria-label="Choose a Costume"]');
        await driver.actions().mouseMove(el)
            .perform();
        await driver.sleep(500); // Wait for thermometer menu to come up
        const input = await findByXpath('//input[@type="file"]');
        await input.sendKeys(path.resolve(__dirname, '../fixtures/paddleball.gif'));

        await findByText('paddleball', scope.costumesTab);
        await findByText('paddleball2', scope.costumesTab);
        await findByText('paddleball3', scope.costumesTab);
        await findByText('paddleball4', scope.costumesTab);
        await findByText('paddleball5', scope.costumesTab);
        await findByText('paddleball6', scope.costumesTab);

        const logs = await getLogs();
        await expect(logs).toEqual([]);
    });

    test('Adding a letter costume through the Letters filter in the library', async () => {
        await loadUri(uri);
        await driver.manage()
            .window()
            .setSize(1244, 768); // Letters filter not visible at 1024 width
        await clickText('Costumes');
        await clickXpath('//button[@aria-label="Choose a Costume"]');
        await clickText('Letters');
        await clickText('Block-a', scope.modal); // Closes modal
        await rightClickText('Block-a', scope.costumesTab); // Make sure it is there
        const logs = await getLogs();
        await expect(logs).toEqual([]);
    });

    test('Costumes animate on mouseover', async () => {
        await loadUri(uri);
        await clickXpath('//button[@aria-label="Choose a Sprite"]');
        const searchElement = await findByXpath("//input[@placeholder='Search']");
        await searchElement.sendKeys('abb');
        const abbyElement = await findByXpath('//*[span[text()="Abby"]]');
        driver.actions()
            .mouseMove(abbyElement)
            .perform();
        // wait for one of Abby's alternate costumes to appear
        await findByXpath('//img[@src="https://cdn.assets.scratch.mit.edu/internalapi/asset/45de34b47a2ce22f6f5d28bb35a44ff5.svg/get/"]');
        const logs = await getLogs();
        await expect(logs).toEqual([]);
    });

    test('Adding multiple costumes at the same time', async () => {
        const files = [
            path.resolve(__dirname, '../fixtures/gh-3582-png.png'),
            path.resolve(__dirname, '../fixtures/100-100.svg')
        ];
        await loadUri(uri);
        await clickText('Costumes');
        const el = await findByXpath('//button[@aria-label="Choose a Costume"]');
        await driver.actions().mouseMove(el)
            .perform();
        await driver.sleep(500); // Wait for thermometer menu to come up
        const input = await findByXpath('//input[@type="file"]');
        await input.sendKeys(files.join('\n'));

        await findByText('gh-3582-png', scope.costumesTab);
        await findByText('100-100', scope.costumesTab);

        const logs = await getLogs();
        await expect(logs).toEqual([]);
    });

    test('Load an invalid svg from scratch3 as costume', async () => {
        await loadUri(uri);
        await clickText('Costumes');
        const el = await findByXpath('//button[@aria-label="Choose a Costume"]');
        await driver.actions().mouseMove(el)
            .perform();
        await driver.sleep(500); // Wait for thermometer menu to come up
        const input = await findByXpath('//input[@type="file"]');
        await input.sendKeys(path.resolve(__dirname, '../fixtures/corrupt-from-scratch3.svg'));
        const costumeTile = await findByText('corrupt-from-scratch3', scope.costumesTab); // Name from filename
        const tileVisible = await costumeTile.isDisplayed();
        await expect(tileVisible).toBe(true);
    });

    test('Load an invalid svg from scratch2 as costume', async () => {
        await loadUri(uri);
        await clickText('Costumes');
        const el = await findByXpath('//button[@aria-label="Choose a Costume"]');
        await driver.actions().mouseMove(el)
            .perform();
        await driver.sleep(500); // Wait for thermometer menu to come up
        const input = await findByXpath('//input[@type="file"]');
        await input.sendKeys(path.resolve(__dirname, '../fixtures/scratch2-corrupted.svg'));
        const costumeTile = await findByText('scratch2-corrupted', scope.costumesTab); // Name from filename
        const tileVisible = await costumeTile.isDisplayed();
        await expect(tileVisible).toBe(true);
    });
});
