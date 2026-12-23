declare module "*.png?inline" {
  const url: string;
  export default url;
}
declare module "*?raw" {
  const content:string;
  export default content;
}
