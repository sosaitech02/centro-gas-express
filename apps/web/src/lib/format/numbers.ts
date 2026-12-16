/**
 * Utilidades de formato numérico para CGE.
 * Trabajan sobre strings decimales (nunca convierten dinero/tasas a `Number`),
 * preservando la precisión que exige el contrato del API.
 */

/** Desplaza el punto decimal de un string decimal exacto. */
function shiftDecimal(value: string, places: number): string {
  const negative = value.trim().startsWith('-');
  const clean = negative ? value.trim().slice(1) : value.trim();
  const [intPartRaw = '0', fracRaw = ''] = clean.split('.');
  const intPart = intPartRaw || '0';
  const digits = intPart + fracRaw;
  const point = intPart.length + places;

  let outInt: string;
  let outFrac: string;

  if (point <= 0) {
    outInt = '0';
    outFrac = '0'.repeat(-point) + digits;
  } else if (point >= digits.length) {
    outInt = digits + '0'.repeat(point - digits.length);
    outFrac = '';
  } else {
    outInt = digits.slice(0, point);
    outFrac = digits.slice(point);
  }

  outInt = outInt.replace(/^0+(?=\d)/, '') || '0';
  return `${negative ? '-' : ''}${outInt}${outFrac ? `.${outFrac}` : ''}`;
}

/** Garantiza exactamente `decimals` decimales (rellena con ceros, no redondea). */
export function formatFixed(value: string, decimals: number): string {
  const trimmed = value.trim();
  if (!/^\d+(\.\d+)?$/.test(trimmed)) return trimmed;
  const [intPart, fracRaw = ''] = trimmed.split('.');
  const frac = (fracRaw + '0'.repeat(decimals)).slice(0, decimals);
  return `${intPart}.${frac}`;
}

/** Tasa decimal (0.1000) → porcentaje editable (10.00). */
export function rateToPercentInput(rate: string): string {
  return formatFixed(shiftDecimal(rate, 2), 2);
}

/** Tasa decimal → texto "% " para mostrar (10.00 %). */
export function formatRateAsPercent(rate: string): string {
  return `${rateToPercentInput(rate)} %`;
}

/** Peso (0.5000) → porcentaje mostrado (50.00 %). */
export function formatWeightAsPercent(weight: string): string {
  return `${formatFixed(shiftDecimal(weight, 2), 2)} %`;
}

/**
 * Porcentaje ingresado (50 / 12.5) → fracción decimal exacta de 4 decimales (0.5000 / 0.1250).
 * Devuelve null si el formato o el rango son inválidos.
 */
export function percentInputToFraction(input: string, maxPercent = 100): string | null {
  const trimmed = input.trim();
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(trimmed)) return null;
  if (Number(trimmed) > maxPercent) return null;
  return formatFixed(shiftDecimal(trimmed, -2), 4);
}

/** Agrupa la parte entera con comas de miles, sin tocar los decimales. */
function groupThousands(intPart: string): string {
  return intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Monto NIO con prefijo, separador de miles y 2 decimales (C$ 2,100.00). */
export function formatNio(amount: string): string {
  const [intPart, frac] = formatFixed(amount, 2).split('.');
  return `C$ ${groupThousands(intPart)}.${frac}`;
}

/** Tipo de cambio USD→NIO con separador de miles y 4 decimales (C$ 36.6200). */
export function formatExchangeRate(rate: string): string {
  const [intPart, frac] = formatFixed(rate, 4).split('.');
  return `C$ ${groupThousands(intPart)}.${frac}`;
}

/** Valida un monto C$ con hasta 2 decimales y lo normaliza. */
export function parseNioAmountInput(input: string): string | null {
  const trimmed = input.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
  return formatFixed(trimmed, 2);
}

/** Compara dos decimales (hasta 4 posiciones) sin usar punto flotante. */
export function compareDecimalStrings(a: string, b: string): number {
  const scaled = (value: string): bigint => {
    const [intPart, fracRaw = ''] = value.trim().split('.');
    const frac = (fracRaw + '0000').slice(0, 4);
    return BigInt(intPart) * 10000n + BigInt(frac);
  };
  const left = scaled(a);
  const right = scaled(b);
  return left === right ? 0 : left < right ? -1 : 1;
}

/** Porcentaje con hasta 2 decimales → centésimas exactas (50.5 → 5050n). */
export function percentToHundredths(input: string): bigint | null {
  const trimmed = input.trim();
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(trimmed)) return null;
  const [intPart, fracRaw = ''] = trimmed.split('.');
  const frac = (fracRaw + '00').slice(0, 2);
  return BigInt(intPart) * 100n + BigInt(frac);
}