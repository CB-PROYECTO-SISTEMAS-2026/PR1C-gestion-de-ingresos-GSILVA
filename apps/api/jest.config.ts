import type {Config} from 'jest';
const config:Config={rootDir:'.',testRegex:'.*\\.spec\\.ts$',transform:{'^.+\\.(t|j)s$':['ts-jest',{tsconfig:'tsconfig.json'}]},moduleFileExtensions:['js','json','ts'],collectCoverageFrom:['src/**/*.ts','!src/main.ts'],coverageDirectory:'coverage',testEnvironment:'node'};
export default config;
