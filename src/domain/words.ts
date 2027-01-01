/** « d'Iris », « de Zoé » : a name after « de ». */
export const ofName = (name: string): string => (/^[aeiouyhâàäéèêëîïôöûüœ]/i.test(name) ? `d'${name}` : `de ${name}`);
