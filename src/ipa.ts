export const IPA_LIMIT=80;
export const ipaGroups={
 common:'ə ɪ ʊ æ ʌ ɒ ɔ ɑ ɜ ɚ ɝ ɛ ɹ ʃ ʒ θ ð ŋ tʃ dʒ eɪ aɪ ɔɪ aʊ oʊ əʊ ɪə eə ʊə iː uː p b t d k ɡ f v s z h m n l r w j a e i o u',
 vowels:'i y ɨ ʉ ɯ u ɪ ʏ ʊ e ø ɘ ɵ ɤ o ə ɛ œ ɜ ɞ ʌ ɔ æ ɐ a ɶ ɑ ɒ ɚ ɝ',
 consonants:'p b t d ʈ ɖ c ɟ k ɡ q ɢ ʔ m ɱ n ɳ ɲ ŋ ɴ ʙ r ʀ ⱱ ɾ ɽ ɸ β f v θ ð s z ʃ ʒ ʂ ʐ ç ʝ x ɣ χ ʁ ħ ʕ h ɦ ɬ ɮ ʋ ɹ ɻ j ɰ l ɭ ʎ ʟ',
 other:'ʘ ǀ ǃ ǂ ǁ ɓ ɗ ʄ ɠ ʛ ʼ ʍ w ɥ ʜ ʢ ʡ ɕ ʑ ɺ ɧ ◌͡◌ ◌͜◌',
 marks:'◌̥ ◌̊ ◌̬ ʰ ◌̹ ◌̜ ◌̟ ◌̠ ◌̈ ◌̽ ◌̩ ◌̍ ◌̯ ˞ ◌̤ ◌̰ ◌̼ ʷ ʲ ˠ ˤ ◌̴ ◌̝ ◌̞ ◌̘ ◌̙ ◌̪ ◌̺ ◌̻ ◌̃ ⁿ ˡ ◌̚',
 prosody:'ˑ ◌̆ . | ‖ ‿ [ ] ( ) ◌̋ ◌́ ◌̄ ◌̀ ◌̏ ˥ ˦ ˧ ˨ ˩ ꜜ ꜛ ◌̌ ◌̂ ◌᷄ ◌᷅ ◌᷈ ↗ ↘',
} as const;

let segmenter:Intl.Segmenter|undefined;
export function ipaCaret(text:string,position:number,direction:-1|1){
 if(typeof Intl.Segmenter==='function')segmenter??=new Intl.Segmenter(undefined,{granularity:'grapheme'});
 const parts=segmenter?[...segmenter.segment(text)].map(part=>part.index):
  [...text.matchAll(/.\p{M}*/gu)].map(match=>match.index!);
 return direction===1?parts.find(index=>index>position)??text.length:
  parts.reverse().find(index=>index<position)??0;
}

export function editIpa(text:string,start:number,end:number,key:string){
 const insert=key.replaceAll('◌','');
 if(!insert&&start===end&&start>0){
  start=ipaCaret(text,start,-1);
 }
 const value=text.slice(0,start)+insert+text.slice(end);
 if(value.length>IPA_LIMIT)return null;
 return {value,caret:start+insert.length};
}

// Nearby sounds are shortcuts, not replacements for the complete IPA inventory.
const relatedSets=[
 ['i','iː','ɪ','y','ɨ'],['u','uː','ʊ','ʉ','ɯ'],['e','eɪ','ɛ','ə','ɜ','ɚ','ɝ'],
 ['a','ɑ','æ','ɐ','ʌ','aɪ','aʊ'],['o','ɔ','ɒ','oʊ','əʊ','ɔɪ'],
 ['ɪə','eə','ʊə'],['p','b','ɓ'],['t','d','ʈ','ɖ'],['k','ɡ','q','ɢ','ɠ'],
 ['f','v','ɸ','β'],['s','z','ʃ','ʒ','ʂ','ʐ'],['θ','ð'],['tʃ','dʒ','ʃ','ʒ'],
 ['m','ɱ','n','ŋ','ɲ','ɳ'],['r','ɹ','ɾ','ʀ','ʁ','ɻ'],['l','ɭ','ʎ','ʟ'],
 ['h','ɦ','ħ','ʕ'],['j','ʝ','ɥ'],['w','ʍ','ʋ'],['ˈ','ˌ','ː','ˑ'],
];
export function relatedIpa(key:string):string[]{
 return [...new Set(relatedSets.filter(set=>set.includes(key)).flat())].filter(k=>k!==key);
}
