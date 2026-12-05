// .svg files imported from code arrive as their markup text (angular.json sets the text loader for them)
declare module '*.svg' {
  const markup: string;
  export default markup;
}
