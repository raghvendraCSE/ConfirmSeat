export const VERHOEFF_D = [[0,1,2,3,4,5,6,7,8,9],[1,2,3,4,0,6,7,8,9,5],[2,3,4,0,1,7,8,9,5,6],[3,4,0,1,2,8,9,5,6,7],[4,0,1,2,3,9,5,6,7,8],[5,9,8,7,6,0,4,3,2,1],[6,5,9,8,7,1,0,4,3,2],[7,6,5,9,8,2,1,0,4,3],[8,7,6,5,9,3,2,1,0,4],[9,8,7,6,5,4,3,2,1,0]];
export const VERHOEFF_P = [[0,1,2,3,4,5,6,7,8,9],[1,5,7,6,2,8,3,0,9,4],[5,8,0,3,7,9,6,1,4,2],[8,9,1,6,0,4,3,5,2,7],[9,4,5,3,1,2,6,8,7,0],[4,2,8,6,5,7,3,9,0,1],[2,7,9,3,8,0,6,4,1,5],[7,0,4,6,9,1,3,2,5,8]];
    // Aadhaar: 12 digits, first digit 2-9, Verhoeff checksum. This only catches typos;
    // real verification needs a UIDAI-licensed e-KYC provider or DigiLocker.
export const isValidAadhaar = (v) => {
      const digits = String(v || '').replace(/\s/g, '');
      if (!/^[2-9]\d{11}$/.test(digits)) return false;
      let c = 0;
      digits.split('').reverse().forEach((ch, i) => { c = VERHOEFF_D[c][VERHOEFF_P[i % 8][Number(ch)]]; });
      return c === 0;
    };
export const normalizeDl = (v) => String(v || '').toUpperCase().replace(/[\s-]/g, '');
export const isValidDl = (v) => /^[A-Z]{2}\d{12,14}$/.test(normalizeDl(v));
export const normalizeReg = (v) => String(v || '').toUpperCase().replace(/[\s-]/g, '');
export const isValidReg = (v) => /^[A-Z]{2}\d{1,2}[A-Z]{1,3}\d{4}$/.test(normalizeReg(v));
export const formatReg = (v) => {
      const m = normalizeReg(v).match(/^([A-Z]{2})(\d{1,2})([A-Z]{1,3})(\d{4})$/);
      return m ? m.slice(1).join(' ') : normalizeReg(v);
    };
export const isFutureDate = (iso) => !!iso && new Date(iso + 'T23:59:59') > new Date();
export const ageFromDob = (iso) => {
      const d = new Date(iso);
      if (isNaN(d)) return 0;
      const n = new Date();
      let a = n.getFullYear() - d.getFullYear();
      const m = n.getMonth() - d.getMonth();
      if (m < 0 || (m === 0 && n.getDate() < d.getDate())) a--;
      return a;
    };

