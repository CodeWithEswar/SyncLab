declare module 'virtual:design-system' {
  export interface Property {
    name: string;
    type: string;
    choices: string[];
    required: boolean;
    description: string;
    initial?: string;
    deprecated: boolean;
  }
  export interface Part {
    name: string;
    source: string;
    usage: string[];
    props: Property[];
    native: number;
  }
  export interface Entry {
    id: string;
    group: string;
    title: string;
    description: string;
    sourceFile: string;
    parts: Part[];
    keywords: string[];
    headings: { text: string; level: 2 | 3 }[];
    preview: boolean;
    controls: { name: string; value: string | number | boolean; choices: string[] }[];
  }
  const catalog: {
    entries: Entry[];
    inventory: { name: string; source: string; feature: string; usage: string[] }[];
    tokens: string[];
    types: string[];
    utilities: string[];
    paths: string[];
  };
  export default catalog;
}
