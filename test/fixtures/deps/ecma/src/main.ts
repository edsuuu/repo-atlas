import type { A } from './a';
import {
  pasta,
} from './pasta';
export * from './b';
import './efeito.css';
import React from 'react';
import z from '@/lib/z';
import ui from 'ui';
import { Button } from 'ui/button';
import cfg from '@time/cfg';
import vazio from 'vazio';
import repetido from 'repetido';
import naoDeclarado from 'nao-declarado';
const c = require('./c');
const d = () => import(/* pedaço */ './d');
const inicio = import('./' + nome);
// import './comentado';
const texto = "import './comentado'";
const molde = `
import './comentado';
${texto}
`;
const barras = /["'`]/;
import './depois-da-regex';
