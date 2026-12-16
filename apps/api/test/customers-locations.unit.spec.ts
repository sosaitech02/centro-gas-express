import { BadRequestException } from '@nestjs/common';
import {
  buildLocationCanonicalFields,
  extractSearchPhoneDigits,
  normalizeNeighborhoodName,
  normalizeNiAddressText,
  normalizeNiPhone,
  stripDiacritics,
  tryNormalizeNiPhone,
} from '../src/modules/customers-locations/utils/ni-normalizer.util';

describe('Ola 2A — Normalizador nicaragüense de teléfonos, barrios y direcciones (PROP-OQ-006)', () => {
  describe('Teléfonos nicaragüenses (8 dígitos)', () => {
    it('acepta 8 dígitos simples, espacios, guiones, paréntesis y prefijo +505 / 505', () => {
      expect(normalizeNiPhone('88881234')).toBe('88881234');
      expect(normalizeNiPhone('8888-1234')).toBe('88881234');
      expect(normalizeNiPhone('8888 1234')).toBe('88881234');
      expect(normalizeNiPhone('+505 8888-1234')).toBe('88881234');
      expect(normalizeNiPhone('(+505) 8888-1234')).toBe('88881234');
      expect(normalizeNiPhone('50588881234')).toBe('88881234');
      expect(normalizeNiPhone('505 2311-4500')).toBe('23114500');
    });

    it('rechaza longitudes incorrectas, letras o prefijos mal formados', () => {
      for (const invalid of [
        '',
        '   ',
        '1234567',
        '123456789',
        '+506 8888-1234',
        '+505 1234567',
        '8888-123A',
        '88+881234',
        '+505+88881234',
      ]) {
        expect(() => normalizeNiPhone(invalid)).toThrow(BadRequestException);
      }
    });

    it('tryNormalizeNiPhone y extractSearchPhoneDigits apoyan búsquedas sin lanzar error', () => {
      expect(tryNormalizeNiPhone('+505 8812-3456')).toBe('88123456');
      expect(tryNormalizeNiPhone('María López')).toBeNull();
      expect(extractSearchPhoneDigits('8812')).toBe('8812');
      expect(extractSearchPhoneDigits('505 8812-3456')).toBe('88123456');
      expect(extractSearchPhoneDigits('abc')).toBeNull();
    });
  });

  describe('Acentos, barrios y diccionario cardinal de Nicaragua', () => {
    it('elimina acentos de forma determinista equivalente a unaccent()', () => {
      expect(stripDiacritics('Sutiabá, León — El Laborío, Ñandú')).toBe(
        'Sutiaba, Leon — El Laborio, Nandu',
      );
      expect(normalizeNeighborhoodName('El Laborío')).toBe('el laborio');
      expect(normalizeNeighborhoodName('  Sutiabá  ')).toBe('sutiaba');
    });

    it('aplica diccionario cardinal abajo<->oeste y arriba<->este de forma idéntica', () => {
      const a = normalizeNiAddressText('De la Iglesia San Juan 2 cdra abajo');
      const b = normalizeNiAddressText('De la iglesia San Juan 2 cuadras al oeste');
      expect(a).toBe('de la iglesia san juan 2 cuadra oeste');
      expect(b).toBe('de la iglesia san juan 2 cuadra oeste');
      expect(a).toBe(b);

      const c = normalizeNiAddressText('Fte. al parque, 3 c arriba y 1/2 c al sur');
      const d = normalizeNiAddressText('Frente al parque 3 cuadras al este y media cuadra sur');
      expect(c).toBe('frente al parque 3 cuadra este y media cuadra sur');
      expect(d).toBe('frente al parque 3 cuadra este y media cuadra sur');
      expect(c).toBe(d);
    });

    it('expande abreviaturas locales de cuadras, varas, kilómetros, esquinas, barrios y portones', () => {
      expect(normalizeNiAddressText('Bo. Sutiabá, esq. opuesta 50 vrs al norte, ptn. azul')).toBe(
        'barrio sutiaba esquina opuesta 50 vara norte porton azul',
      );
      expect(normalizeNiAddressText('Km 92 carretera a Poneloya, rpto. Guadalupe, mza. B')).toBe(
        'kilometro 92 carretera a poneloya reparto guadalupe manzana b',
      );
    });

    it('ensambla campos canónicos manteniendo separados dirección principal y referencias', () => {
      const result = buildLocationCanonicalFields({
        neighborhoodName: 'El Laborío',
        primaryAddress: 'De la Iglesia 2 cdra abajo',
        additionalReferences: 'Portón azul, casa esquinera',
      });

      expect(result.normalizedPrimaryAddress).toBe('de la iglesia 2 cuadra oeste');
      expect(result.normalizedReferences).toBe('porton azul casa esquinera');
      expect(result.searchTextCanonical).toBe(
        'el laborio de la iglesia 2 cuadra oeste porton azul casa esquinera',
      );
    });

    it('deja normalizedReferences en null si no hay referencias adicionales', () => {
      const result = buildLocationCanonicalFields({
        neighborhoodName: 'Sutiaba',
        primaryAddress: 'Fte. al parque central',
        additionalReferences: '   ',
      });

      expect(result.normalizedReferences).toBeNull();
      expect(result.searchTextCanonical).toBe('sutiaba frente al parque central');
    });
  });
});
