(() => {
  'use strict';


  const VAT_RATE = 20;

  const DRINKS = {
    beer: {
      label: 'Beer & lager',
      hint: 'Lager, ale, stout, bitter, wheat beer',
      icon: 'i-beer'
    },
    cider: {
      label: 'Cider & perry',
      hint: 'Apple and pear ciders, including perry',
      icon: 'i-cider'
    },
    wine: {
      label: 'Wine',
      hint: 'Red, white, rosé and fortified wines',
      icon: 'i-wine'
    },
    sparkling: {
      label: 'Sparkling wine',
      hint: 'Champagne, prosecco, cava and English sparkling',
      icon: 'i-sparkling'
    },
    spirits: {
      label: 'Spirits',
      hint: 'Gin, vodka, whisky, rum, brandy and tequila',
      icon: 'i-spirits'
    },
    liqueurs: {
      label: 'Liqueurs',
      hint: 'Cream liqueurs, amaretto, limoncello and similar',
      icon: 'i-liqueurs'
    },
    rtd: {
      label: 'Ready-to-drink',
      hint: 'Alcopops, premixed cans, hard seltzers, canned cocktails',
      icon: 'i-rtd'
    },
    low: {
      label: 'Low & no alcohol',
      hint: '0.0% and low-alcohol beer, wine and cider — still 20% VAT',
      icon: 'i-low'
    },
    other: {
      label: 'Other alcoholic drink',
      hint: 'Mead, sake, shandy or anything else',
      icon: 'i-other'
    }
  };

  const DRINK_KEYS = Object.keys(DRINKS);

  const BASIS = {
    inclusive: {
      head: '(incl. VAT)',
      inline: 'incl. VAT',
      vatAction: 'included',
      print: 'Prices entered: VAT included'
    },
    exclusive: {
      head: '(excl. VAT)',
      inline: 'excl. VAT',
      vatAction: 'added',
      print: 'Prices entered: VAT excluded'
    }
  };


  const state = {
    basis: 'inclusive',
    items: [],
    isExample: false
  };

  const rows = new Map();
  const rowCleanups = new Map();
  let nextId = 1;
  let toastTimer = null;
  let copyTimer = null;

  const els = {
    items: document.getElementById('items'),
    addBtn: document.getElementById('addBtn'),
    addBtnLabel: document.getElementById('addBtnLabel'),
    addBtnHint: document.getElementById('addBtnHint'),
    resetBtn: document.getElementById('resetBtn'),
    exampleBadge: document.getElementById('exampleBadge'),
    basisRadios: Array.from(document.querySelectorAll('input[name="basis"]')),
    priceBasisHead: document.getElementById('priceBasisHead'),
    printBasis: document.getElementById('printBasis'),
    summaryTotal: document.getElementById('summaryTotal'),
    summaryCaption: document.getElementById('summaryCaption'),
    summaryCount: document.getElementById('summaryCount'),
    netTotal: document.getElementById('netTotal'),
    vatTotal: document.getElementById('vatTotal'),
    grossTotal: document.getElementById('grossTotal'),
    vatAction: document.getElementById('vatAction'),
    barNet: document.getElementById('barNet'),
    barVat: document.getElementById('barVat'),
    barNetLabel: document.getElementById('barNetLabel'),
    barVatLabel: document.getElementById('barVatLabel'),
    copyBtn: document.getElementById('copyBtn'),
    copyBtnLabel: document.getElementById('copyBtnLabel'),
    printBtn: document.getElementById('printBtn'),
    toast: document.getElementById('toast')
  };


  const moneyFormatter = new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: 'GBP',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  function formatMoney(pence) {
    return moneyFormatter.format(pence / 100);
  }

  function parseDecimal(raw) {
    if (raw === null || raw === undefined) return null;
    const value = String(raw).trim().replace(/,/g, '.');
    if (!value || value === '.' || !/^\d*\.?\d*$/.test(value)) return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  function parsePrice(raw) {
    const number = parseDecimal(raw);
    if (number === null || number < 0 || number > 999999.99) return null;
    return Math.round(number * 100) / 100;
  }

  function parseQty(raw) {
    const number = parseDecimal(raw);
    if (number === null || number <= 0 || number > 99999.99) return null;
    return Math.round(number * 100) / 100;
  }


  function cleanDecimalInput(raw, decimals, maxIntegerDigits) {
    let value = String(raw).replace(/[£\s]/g, '');

    if (value.includes(',') && value.includes('.')) {
      value = value.replace(/,/g, '');
    } else {
      value = value.replace(/,/g, '.');
    }

    value = value.replace(/[^\d.]/g, '');
    if (!value) return '';

    const dotIndex = value.indexOf('.');
    let integerPart = dotIndex === -1 ? value : value.slice(0, dotIndex);
    let decimalPart = dotIndex === -1 ? null : value.slice(dotIndex + 1).replace(/\./g, '');

    integerPart = integerPart.replace(/^0+(?=\d)/, '').slice(0, maxIntegerDigits);
    if (!integerPart && decimalPart !== null) integerPart = '0';

    if (decimalPart === null) return integerPart;
    return integerPart + '.' + decimalPart.slice(0, decimals);
  }

  function formatQty(number) {
    const rounded = Math.round(number * 100) / 100;
    if (Number.isInteger(rounded)) return String(rounded);
    return String(rounded).replace(/0+$/, '').replace(/\.$/, '');
  }

  function makeItem(overrides = {}) {
    return {
      id: nextId++,
      type: 'beer',
      price: '',
      qty: '1',
      touchedPrice: false,
      touchedQty: false,
      ...overrides
    };
  }

  function calcLine(item, basis) {
    const price = parsePrice(item.price);
    const qty = parseQty(item.qty);
    if (price === null || qty === null) return null;

    const pricePence = Math.round(price * 100);

    if (basis === 'inclusive') {
      const gross = Math.round(pricePence * qty);
      const vat = Math.round(gross / 6); // 20 / 120 = one-sixth
      return { net: gross - vat, vat, gross };
    }

    const net = Math.round(pricePence * qty);
    const vat = Math.round((net * VAT_RATE) / 100);
    return { net, vat, gross: net + vat };
  }

  function computeTotals() {
    const totals = { net: 0, vat: 0, gross: 0, count: 0, lines: [] };

    state.items.forEach((item) => {
      const line = calcLine(item, state.basis);
      if (!line) return;

      totals.net += line.net;
      totals.vat += line.vat;
      totals.gross += line.gross;
      totals.count += 1;
      totals.lines.push({
        item,
        line,
        drink: DRINKS[item.type],
        price: parsePrice(item.price),
        qty: parseQty(item.qty)
      });
    });

    return totals;
  }

  function useSvgIcon(svgUse, iconId) {
    if (svgUse) svgUse.setAttribute('href', '#' + iconId);
  }


  function showToast(message, isError = false) {
    if (!els.toast) return;
    window.clearTimeout(toastTimer);
    els.toast.textContent = message;
    els.toast.classList.toggle('is-error', isError);
    els.toast.classList.add('is-visible');
    toastTimer = window.setTimeout(() => {
      els.toast.classList.remove('is-visible');
    }, 3200);
  }

  function setCopiedState() {
    window.clearTimeout(copyTimer);
    els.copyBtn.classList.add('is-copied');
    els.copyBtnLabel.textContent = 'Copied!';
    useSvgIcon(els.copyBtn.querySelector('use'), 'i-check');

    copyTimer = window.setTimeout(() => {
      els.copyBtn.classList.remove('is-copied');
      els.copyBtnLabel.textContent = 'Copy summary';
      useSvgIcon(els.copyBtn.querySelector('use'), 'i-copy');
    }, 2000);
  }


  function updateBasisUI() {
    const copy = BASIS[state.basis];

    els.basisRadios.forEach((radio) => {
      radio.checked = radio.value === state.basis;
    });

    els.priceBasisHead.textContent = copy.head;
    els.vatAction.textContent = copy.vatAction;
    els.printBasis.textContent = copy.print;

    document.querySelectorAll('.js-basis-inline').forEach((node) => {
      node.textContent = copy.inline;
    });
  }

  function hideExampleBadge() {
    if (!state.isExample) return;
    state.isExample = false;
    els.exampleBadge.classList.add('is-hidden');
  }


  function buildOptionsMarkup(item, id) {
    return DRINK_KEYS.map((key) => {
      const drink = DRINKS[key];
      const selected = key === item.type;
      return `
        <div class="drink-option" id="drink-opt-${id}-${key}" role="option" data-value="${key}" aria-selected="${selected}">
          <span class="drink-option-icon" aria-hidden="true">
            <svg class="icon"><use href="#${drink.icon}"></use></svg>
          </span>
          <span class="drink-option-text">
            <strong>${drink.label}</strong>
            <small>${drink.hint}</small>
          </span>
          <svg class="icon drink-option-check" aria-hidden="true"><use href="#i-check"></use></svg>
        </div>`;
    }).join('');
  }

  function createRowElement(item, animate) {
    const id = item.id;
    const drink = DRINKS[item.type];
    const row = document.createElement('div');
    row.className = 'item' + (animate ? ' is-new' : '');
    row.id = `item-${id}`;
    row.dataset.id = String(id);

    row.innerHTML = `
      <div class="item-field item-field--drink">
        <span class="field-label" id="drink-label-${id}">Drink</span>
        <button type="button" class="drink-trigger" id="drink-trigger-${id}"
          aria-haspopup="listbox" aria-expanded="false"
          aria-controls="drink-menu-${id}"
          aria-labelledby="drink-label-${id} drink-value-${id}"
          aria-describedby="drink-hint-${id}">
          <span class="drink-icon" aria-hidden="true">
            <svg class="icon"><use href="#${drink.icon}"></use></svg>
          </span>
          <span class="drink-trigger-text">
            <strong id="drink-value-${id}">${drink.label}</strong>
            <small id="drink-hint-${id}">${drink.hint}</small>
          </span>
          <svg class="icon chevron" aria-hidden="true"><use href="#i-chevron"></use></svg>
        </button>
        <div class="drink-menu" id="drink-menu-${id}" role="listbox" aria-labelledby="drink-label-${id}" hidden>
          <div class="drink-menu-head" aria-hidden="true">
            <span>Choose a drink</span>
            <span>All 20% VAT</span>
          </div>
          ${buildOptionsMarkup(item, id)}
        </div>
      </div>

      <div class="item-field item-field--price">
        <label class="field-label" for="price-${id}">Price per unit <span class="basis-inline js-basis-inline">${BASIS[state.basis].inline}</span></label>
        <div class="money-input">
          <span class="currency" aria-hidden="true">£</span>
          <input id="price-${id}" name="price-${id}" type="text" inputmode="decimal" autocomplete="off"
            maxlength="9" placeholder="0.00" value="${item.price}" aria-describedby="price-error-${id}">
        </div>
        <p class="field-error" id="price-error-${id}" hidden>Enter a price</p>
      </div>

      <div class="item-field item-field--qty">
        <label class="field-label" for="qty-${id}">Quantity</label>
        <div class="stepper">
          <button type="button" class="stepper-btn js-step-down" aria-label="Decrease quantity">
            <svg class="icon" aria-hidden="true"><use href="#i-minus"></use></svg>
          </button>
          <input id="qty-${id}" name="qty-${id}" type="text" inputmode="decimal" autocomplete="off"
            maxlength="8" placeholder="1" value="${item.qty}" aria-describedby="qty-error-${id}">
          <button type="button" class="stepper-btn js-step-up" aria-label="Increase quantity">
            <svg class="icon" aria-hidden="true"><use href="#i-plus"></use></svg>
          </button>
        </div>
        <p class="field-error" id="qty-error-${id}" hidden>Enter a quantity above 0</p>
      </div>

      <div class="item-total is-empty">
        <span class="field-label">Line total</span>
        <strong class="line-gross">—</strong>
        <small class="line-vat">Add a price</small>
      </div>

      <button type="button" class="remove-btn" aria-label="Remove ${drink.label}">
        <svg class="icon" aria-hidden="true"><use href="#i-trash"></use></svg>
      </button>`;

    wireRow(row, item);
    useSvgIcon(row.querySelector('.drink-trigger .drink-icon use'), drink.icon);

    return row;
  }

  function appendRow(item, animate) {
    const row = createRowElement(item, animate);
    rows.set(item.id, row);
    els.items.appendChild(row);
    refreshRow(item);

    if (animate) {
      window.setTimeout(() => row.classList.remove('is-new'), 380);
    }

    return row;
  }

  function createEmptyState() {
    const empty = document.createElement('div');
    empty.className = 'items-empty';
    empty.innerHTML = `
      <span class="items-empty-icon" aria-hidden="true">
        <svg class="icon"><use href="#i-receipt"></use></svg>
      </span>
      <strong>Your drinks list is empty</strong>
      <span>Add a drink and enter its price to see the VAT.</span>`;
    return empty;
  }

  function renderEmptyState() {
    els.items.innerHTML = '';
    els.items.appendChild(createEmptyState());
  }


  function wireRow(row, item) {
    const id = item.id;
    const drinkField = row.querySelector('.item-field--drink');
    const trigger = row.querySelector('.drink-trigger');
    const triggerIconUse = trigger.querySelector('.drink-icon use');
    const triggerValue = trigger.querySelector('.drink-trigger-text strong');
    const triggerHint = trigger.querySelector('.drink-trigger-text small');
    const menu = row.querySelector('.drink-menu');
    const optionEls = Array.from(menu.querySelectorAll('.drink-option'));
    const removeBtn = row.querySelector('.remove-btn');

    const priceInput = row.querySelector(`#price-${id}`);
    const qtyInput = row.querySelector(`#qty-${id}`);
    const stepDown = row.querySelector('.js-step-down');
    const stepUp = row.querySelector('.js-step-up');

    let isOpen = false;
    let activeIndex = Math.max(0, DRINK_KEYS.indexOf(item.type));
    let typeBuffer = '';
    let typeTimer = null;

    function setActive(index) {
      activeIndex = (index + optionEls.length) % optionEls.length;
      optionEls.forEach((option, optionIndex) => {
        option.classList.toggle('is-active', optionIndex === activeIndex);
      });

      const activeOption = optionEls[activeIndex];
      trigger.setAttribute('aria-activedescendant', activeOption.id);

      const top = activeOption.offsetTop;
      const bottom = top + activeOption.offsetHeight;
      if (top < menu.scrollTop) {
        menu.scrollTop = top;
      } else if (bottom > menu.scrollTop + menu.clientHeight) {
        menu.scrollTop = bottom - menu.clientHeight;
      }
    }

    function setOpen(open) {
      isOpen = open;
      trigger.setAttribute('aria-expanded', String(open));
      menu.hidden = !open;
      row.classList.toggle('has-menu-open', open);

      if (open) {
        menu.classList.remove('is-up');
        const fieldRect = drinkField.getBoundingClientRect();
        const menuHeight = Math.min(menu.scrollHeight, window.innerHeight * 0.62, 392);
        const spaceBelow = window.innerHeight - fieldRect.bottom - 8;
        const spaceAbove = fieldRect.top - 8;
        if (spaceBelow < menuHeight && spaceAbove > spaceBelow) {
          menu.classList.add('is-up');
        }

        activeIndex = Math.max(0, DRINK_KEYS.indexOf(item.type));
        setActive(activeIndex);
      } else {
        menu.classList.remove('is-up');
        trigger.removeAttribute('aria-activedescendant');
        optionEls.forEach((option) => option.classList.remove('is-active'));
      }
    }

    function updateTrigger() {
      const drink = DRINKS[item.type];
      triggerValue.textContent = drink.label;
      triggerHint.textContent = drink.hint;
      useSvgIcon(triggerIconUse, drink.icon);
      removeBtn.setAttribute('aria-label', `Remove ${drink.label}`);
    }

    function selectOption(index) {
      const key = DRINK_KEYS[index];
      if (!key) return;

      const changed = key !== item.type;
      item.type = key;

      optionEls.forEach((option, optionIndex) => {
        option.setAttribute('aria-selected', String(optionIndex === index));
      });

      updateTrigger();
      setOpen(false);
      trigger.focus();

      if (changed) {
        hideExampleBadge();
        refreshRow(item);
        updateSummary();
      }
    }

    function runTypeahead(character) {
      typeBuffer += character.toLowerCase();
      window.clearTimeout(typeTimer);
      typeTimer = window.setTimeout(() => { typeBuffer = ''; }, 700);

      let matchIndex = DRINK_KEYS.findIndex((key) => DRINKS[key].label.toLowerCase().startsWith(typeBuffer));

      if (matchIndex === -1 && typeBuffer.length > 1) {
        typeBuffer = character.toLowerCase();
        matchIndex = DRINK_KEYS.findIndex((key) => DRINKS[key].label.toLowerCase().startsWith(typeBuffer));
      }

      if (matchIndex !== -1) {
        if (!isOpen) setOpen(true);
        setActive(matchIndex);
      }
    }

    trigger.addEventListener('click', () => {
      setOpen(!isOpen);
    });

    trigger.addEventListener('keydown', (event) => {
      const key = event.key;

      if (key === 'ArrowDown' || key === 'ArrowUp') {
        event.preventDefault();
        if (!isOpen) {
          setOpen(true);
        } else {
          setActive(activeIndex + (key === 'ArrowDown' ? 1 : -1));
        }
        return;
      }

      if (key === 'Home' || key === 'End') {
        if (isOpen) {
          event.preventDefault();
          setActive(key === 'Home' ? 0 : optionEls.length - 1);
        }
        return;
      }

      if (key === 'Enter' || key === ' ') {
        event.preventDefault();
        if (isOpen) {
          selectOption(activeIndex);
        } else {
          setOpen(true);
        }
        return;
      }

      if (key === 'Escape') {
        if (isOpen) {
          event.preventDefault();
          setOpen(false);
        }
        return;
      }

      if (key === 'Tab') {
        if (isOpen) setOpen(false);
        return;
      }

      if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey && /\S/.test(key)) {
        event.preventDefault();
        runTypeahead(key);
      }
    });

    optionEls.forEach((option, index) => {
      option.addEventListener('pointerenter', () => {
        if (isOpen && activeIndex !== index) setActive(index);
      });
      option.addEventListener('click', () => {
        selectOption(index);
      });
    });

    const onDocumentPointerDown = (event) => {
      if (isOpen && !drinkField.contains(event.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', onDocumentPointerDown);

    rowCleanups.set(id, () => {
      document.removeEventListener('pointerdown', onDocumentPointerDown);
      window.clearTimeout(typeTimer);
    });

    priceInput.addEventListener('input', () => {
      const cleaned = cleanDecimalInput(priceInput.value, 2, 6);
      if (priceInput.value !== cleaned) priceInput.value = cleaned;
      item.price = cleaned;
      hideExampleBadge();
      refreshRow(item);
      updateSummary();
    });

    priceInput.addEventListener('blur', () => {
      item.touchedPrice = true;
      const value = parsePrice(item.price);
      if (value !== null) {
        item.price = value.toFixed(2);
        priceInput.value = item.price;
      }
      refreshRow(item);
      updateSummary();
    });

    qtyInput.addEventListener('input', () => {
      const cleaned = cleanDecimalInput(qtyInput.value, 2, 5);
      if (qtyInput.value !== cleaned) qtyInput.value = cleaned;
      item.qty = cleaned;
      hideExampleBadge();
      refreshRow(item);
      updateSummary();
    });

    qtyInput.addEventListener('blur', () => {
      item.touchedQty = true;
      const value = parseQty(item.qty);
      if (value !== null) {
        item.qty = formatQty(value);
        qtyInput.value = item.qty;
      }
      refreshRow(item);
      updateSummary();
    });

    function stepQuantity(delta) {
      const current = parseQty(item.qty);
      let next;

      if (current === null) {
        next = 1;
      } else if (delta > 0) {
        next = current + 1;
      } else {
        next = Math.max(1, current - 1);
      }

      item.qty = formatQty(next);
      qtyInput.value = item.qty;
      item.touchedQty = true;
      hideExampleBadge();
      refreshRow(item);
      updateSummary();
    }

    stepDown.addEventListener('click', () => stepQuantity(-1));
    stepUp.addEventListener('click', () => stepQuantity(1));

    removeBtn.addEventListener('click', () => {
      removeItem(item, row);
    });
  }


  function refreshRow(item) {
    const row = rows.get(item.id);
    if (!row) return;

    const id = item.id;
    const priceInput = row.querySelector(`#price-${id}`);
    const priceWrap = priceInput.closest('.money-input');
    const priceError = row.querySelector(`#price-error-${id}`);
    const qtyInput = row.querySelector(`#qty-${id}`);
    const qtyWrap = qtyInput.closest('.stepper');
    const qtyError = row.querySelector(`#qty-error-${id}`);
    const stepDown = row.querySelector('.js-step-down');
    const stepUp = row.querySelector('.js-step-up');

    const price = parsePrice(item.price);
    const qty = parseQty(item.qty);
    const priceInvalid = price === null;
    const qtyInvalid = qty === null;
    const showPriceError = item.touchedPrice && priceInvalid;
    const showQtyError = item.touchedQty && qtyInvalid;

    // Price validation feedback
    priceWrap.classList.toggle('has-error', showPriceError);
    priceError.hidden = !showPriceError;
    priceError.textContent = item.price.trim() === '' ? 'Enter a price' : 'Check the price';
    if (showPriceError) {
      priceInput.setAttribute('aria-invalid', 'true');
    } else {
      priceInput.removeAttribute('aria-invalid');
    }

    qtyWrap.classList.toggle('has-error', showQtyError);
    qtyError.hidden = !showQtyError;
    qtyError.textContent = item.qty.trim() === '' ? 'Enter a quantity' : 'Quantity must be above 0';
    if (showQtyError) {
      qtyInput.setAttribute('aria-invalid', 'true');
    } else {
      qtyInput.removeAttribute('aria-invalid');
    }

    stepDown.disabled = qty !== null && qty <= 1;
    stepUp.disabled = qty !== null && qty >= 99999;

    const totalEl = row.querySelector('.item-total');
    const grossEl = row.querySelector('.line-gross');
    const vatEl = row.querySelector('.line-vat');
    const line = calcLine(item, state.basis);

    if (!line) {
      totalEl.classList.add('is-empty');
      grossEl.textContent = '—';
      vatEl.textContent = priceInvalid ? 'Add a price' : 'Check quantity';
    } else {
      totalEl.classList.remove('is-empty');
      grossEl.textContent = formatMoney(line.gross);
      vatEl.textContent = `incl. ${formatMoney(line.vat)} VAT`;
    }
  }

  function updateChrome() {
    const isEmpty = state.items.length === 0;
    els.addBtnLabel.textContent = isEmpty ? 'Add your first drink' : 'Add another drink';
    els.addBtnHint.textContent = isEmpty
      ? 'Start a drinks list and the VAT will appear here'
      : 'Build a mixed round, order or stock list';
    els.exampleBadge.classList.toggle('is-hidden', !state.isExample);
  }

  function updateSummary() {
    const totals = computeTotals();
    const hasDrinks = totals.count > 0;
    const hasValue = totals.gross > 0;

    els.summaryTotal.textContent = formatMoney(totals.gross);
    els.netTotal.textContent = formatMoney(totals.net);
    els.vatTotal.textContent = formatMoney(totals.vat);
    els.grossTotal.textContent = formatMoney(totals.gross);

    els.summaryCount.textContent = !hasDrinks
      ? 'No drinks yet'
      : totals.count === 1
        ? '1 drink'
        : `${totals.count} drinks`;

    if (!hasDrinks) {
      els.summaryCaption.textContent = 'Add a price to see your VAT.';
    } else if (state.basis === 'inclusive') {
      els.summaryCaption.textContent = `includes ${formatMoney(totals.vat)} VAT`;
    } else {
      els.summaryCaption.textContent = `${formatMoney(totals.net)} net + ${formatMoney(totals.vat)} VAT`;
    }

    if (hasValue) {
      const vatPct = Math.round((totals.vat / totals.gross) * 100);
      const netPct = 100 - vatPct;

      els.barNet.hidden = false;
      els.barVat.hidden = totals.vat <= 0;
      els.barNet.style.flexGrow = String(Math.max(totals.net, 1));
      els.barVat.style.flexGrow = String(Math.max(totals.vat, 1));

      els.barVatLabel.textContent = totals.vat > 0 && vatPct === 0 ? '<1%' : `${vatPct}%`;
      els.barNetLabel.textContent = totals.vat > 0 && vatPct === 0 ? '>99%' : `${netPct}%`;
    } else {
      els.barNet.hidden = false;
      els.barVat.hidden = true;
      els.barNet.style.flexGrow = '1';
      els.barVat.style.flexGrow = '0';
      els.barNetLabel.textContent = '—';
      els.barVatLabel.textContent = '—';
    }
  }


  function addItem() {
    hideExampleBadge();

    const previousType = state.items.length
      ? state.items[state.items.length - 1].type
      : 'beer';

    const item = makeItem({ type: previousType });
    state.items.push(item);

    const empty = els.items.querySelector('.items-empty');
    if (empty) empty.remove();

    const row = appendRow(item, true);
    updateChrome();
    updateSummary();

    const priceInput = row.querySelector(`#price-${item.id}`);
    if (priceInput) priceInput.focus();
  }

  function removeItem(item, row) {
    const cleanup = rowCleanups.get(item.id);
    if (cleanup) cleanup();
    rowCleanups.delete(item.id);
    rows.delete(item.id);

    const removedIndex = state.items.findIndex((entry) => entry.id === item.id);
    state.items = state.items.filter((entry) => entry.id !== item.id);
    row.remove();
    hideExampleBadge();

    if (state.items.length === 0) {
      renderEmptyState();
      updateChrome();
      updateSummary();
      els.addBtn.focus({ preventScroll: true });
      return;
    }

    updateChrome();
    updateSummary();

    const focusIndex = Math.min(Math.max(removedIndex, 0), state.items.length - 1);
    const nextRow = rows.get(state.items[focusIndex].id);
    const target = nextRow ? nextRow.querySelector('.drink-trigger') : els.addBtn;
    if (target) target.focus({ preventScroll: true });
  }

  function startOver() {
    rowCleanups.forEach((cleanup) => cleanup());
    rowCleanups.clear();
    rows.clear();
    els.items.innerHTML = '';

    nextId = 1;
    state.isExample = false;
    state.basis = 'inclusive';

    const item = makeItem({ type: 'beer' });
    state.items = [item];

    updateBasisUI();
    appendRow(item, true);
    updateChrome();
    updateSummary();

    const priceInput = document.querySelector(`#price-${item.id}`);
    if (priceInput) priceInput.focus({ preventScroll: true });

    showToast('Cleared — ready for a new list.');
  }


  function buildSummaryText(totals) {
    const lines = [
      'THE VAT CELLAR — UK VAT SUMMARY',
      `Prices entered: ${state.basis === 'inclusive' ? 'VAT included' : 'VAT excluded'}`,
      ''
    ];

    totals.lines.forEach(({ line, drink, price, qty }) => {
      lines.push(
        `• ${drink.label} — ${formatQty(qty)} × ${formatMoney(Math.round(price * 100))} = ${formatMoney(line.gross)} (incl. VAT ${formatMoney(line.vat)})`
      );
    });

    lines.push('');
    lines.push(`Net (excl. VAT): ${formatMoney(totals.net)}`);
    lines.push(`VAT at 20% (${state.basis === 'inclusive' ? 'included' : 'added'}): ${formatMoney(totals.vat)}`);
    lines.push(`Gross (incl. VAT): ${formatMoney(totals.gross)}`);
    lines.push('');
    lines.push('VAT rate: 20% (UK standard rate)');
    lines.push('For guidance only — not tax advice.');

    return lines.join('\n');
  }

  function legacyCopy(text) {
    const previouslyFocused = document.activeElement;
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '0';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';

    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);

    let succeeded = false;
    try {
      succeeded = document.execCommand('copy');
    } catch (error) {
      succeeded = false;
    }

    textarea.remove();
    if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
      previouslyFocused.focus({ preventScroll: true });
    }

    return succeeded;
  }

  function copySummary() {
    const totals = computeTotals();

    if (totals.count === 0) {
      showToast('Add a drink and a price first.', true);
      return;
    }

    const text = buildSummaryText(totals);

    if (legacyCopy(text)) {
      setCopiedState();
      showToast('Summary copied to clipboard.');
      return;
    }

    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(text)
        .then(() => {
          setCopiedState();
          showToast('Summary copied to clipboard.');
        })
        .catch(() => {
          showToast('Couldn’t copy automatically. Please copy the summary manually.', true);
        });
    } else {
      showToast('Couldn’t copy automatically. Please copy the summary manually.', true);
    }
  }

  function printSummary() {
    const totals = computeTotals();

    if (totals.count === 0) {
      showToast('Add a drink and a price first.', true);
      return;
    }

    window.print();
  }


  function init() {
    els.addBtn.addEventListener('click', addItem);
    els.resetBtn.addEventListener('click', startOver);
    els.copyBtn.addEventListener('click', copySummary);
    els.printBtn.addEventListener('click', printSummary);

    els.basisRadios.forEach((radio) => {
      radio.addEventListener('change', () => {
        if (!radio.checked) return;

        state.basis = radio.value;
        hideExampleBadge();
        updateBasisUI();
        state.items.forEach((item) => refreshRow(item));
        updateSummary();
      });
    });

    state.basis = 'inclusive';
    state.isExample = true;

    const example = makeItem({
      type: 'beer',
      price: '6.00',
      qty: '4',
      touchedPrice: true,
      touchedQty: true
    });
    state.items = [example];

    appendRow(example, false);
    updateBasisUI();
    updateChrome();
    updateSummary();
  }

  init();
})();
