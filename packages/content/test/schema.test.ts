import { describe, expect, it } from 'vitest';
import { CourseSchema, QuestionSchema, TopicSchema } from '../src/schema.js';
describe('content schemas', () => {
  it('accepts a course and rejects invalid accent', () => {
    expect(CourseSchema.safeParse({slug:'biology',title:'AP Biology',accent:'green',units:[{number:1,title:'Chemistry'}]}).success).toBe(true);
    expect(CourseSchema.safeParse({slug:'biology',title:'AP Biology',accent:'red',units:[]}).success).toBe(false);
  });
  it('accepts topic and question records', () => {
    expect(TopicSchema.safeParse({id:'1.2',title:'Topic',objectives:[],cedUrl:'https://example.com',keyIdeas:[],videos:[],practice:{official:[]}}).success).toBe(true);
    expect(QuestionSchema.safeParse({id:'q1',topicId:'1.2',kind:'mcq',stem:'Which?',difficulty:2,source:'generated'}).success).toBe(true);
  });
});
